"use server";

import { revalidatePath } from "next/cache";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizarTelefone } from "@/lib/utils";
import type { Profile } from "@/types/database";

export interface EstadoForm {
  ok: boolean;
  msg: string | null;
}

async function exigirAdmin() {
  const ctx = await getUsuarioAtual();
  if (!ctx.isAdmin) throw new Error("Apenas o gestor pode alterar as configurações.");
  return ctx;
}

function revalidar() {
  revalidatePath("/configuracoes");
  revalidatePath("/");
  revalidatePath("/funil");
  revalidatePath("/imobiliaria");
  revalidatePath("/imobiliaria/empreendimentos");
}

// ---------------------------------------------------------------------
// IA e roleta
// ---------------------------------------------------------------------

export async function alternarIAGlobal(ligar: boolean) {
  const { supabase } = await exigirAdmin();
  const { error } = await supabase.from("configuracoes").update({ ia_ativa_global: ligar }).eq("id", 1);
  if (error) throw new Error(error.message);
  revalidar();
}

export async function salvarConfiguracoes(_e: EstadoForm, fd: FormData): Promise<EstadoForm> {
  try {
    const { supabase } = await exigirAdmin();
    const tempo = Number(fd.get("tempo_limite_aceite_min"));
    const repasses = Number(fd.get("max_repasses"));
    const mensagem = String(fd.get("mensagem_inicial_ia") || "").trim();

    if (!Number.isInteger(tempo) || tempo < 1 || tempo > 240) return { ok: false, msg: "Tempo de aceite: de 1 a 240 minutos." };
    if (!Number.isInteger(repasses) || repasses < 0 || repasses > 50) return { ok: false, msg: "Repasses: de 0 a 50." };
    if (mensagem.length < 10) return { ok: false, msg: "Escreva a mensagem inicial da IA." };

    const { error } = await supabase
      .from("configuracoes")
      .update({ tempo_limite_aceite_min: tempo, max_repasses: repasses, mensagem_inicial_ia: mensagem.slice(0, 1000) })
      .eq("id", 1);
    if (error) return { ok: false, msg: error.message };

    revalidar();
    return { ok: true, msg: "Configurações salvas." };
  } catch (e) {
    return { ok: false, msg: e instanceof Error ? e.message : "Erro ao salvar." };
  }
}

// ---------------------------------------------------------------------
// Corretores
// ---------------------------------------------------------------------

export async function atualizarCorretor(
  id: string,
  dados: Partial<Pick<Profile, "pausado_roleta" | "ativo" | "nome" | "telefone_whatsapp">>
) {
  const { supabase } = await exigirAdmin();
  const limpo: Record<string, unknown> = {};
  if (typeof dados.pausado_roleta === "boolean") limpo.pausado_roleta = dados.pausado_roleta;
  if (typeof dados.ativo === "boolean") limpo.ativo = dados.ativo;
  if (typeof dados.nome === "string" && dados.nome.trim()) limpo.nome = dados.nome.trim();
  if (dados.telefone_whatsapp !== undefined) limpo.telefone_whatsapp = normalizarTelefone(dados.telefone_whatsapp);

  const { error } = await supabase.from("profiles").update(limpo).eq("id", id);
  if (error) throw new Error(error.message);
  revalidar();
}

/** Sobe ou desce o corretor na fila da roleta. */
export async function moverNaFila(id: string, direcao: "subir" | "descer") {
  const { supabase } = await exigirAdmin();
  const { data } = await supabase
    .from("profiles")
    .select("id, ordem_roleta")
    .eq("role", "corretor")
    .order("ordem_roleta")
    .order("id");
  const lista = (data ?? []) as { id: string; ordem_roleta: number }[];
  const i = lista.findIndex((c) => c.id === id);
  const j = direcao === "subir" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= lista.length) return;

  [lista[i], lista[j]] = [lista[j], lista[i]];
  // renumera 1..n para não haver empate
  for (let k = 0; k < lista.length; k++) {
    await supabase.from("profiles").update({ ordem_roleta: k + 1 }).eq("id", lista[k].id);
  }
  revalidar();
}

/** Cria o login do corretor direto pelo CRM (sem precisar abrir o Supabase). */
export async function criarCorretor(_e: EstadoForm, fd: FormData): Promise<EstadoForm> {
  try {
    await exigirAdmin();
    const nome = String(fd.get("nome") || "").trim();
    const email = String(fd.get("email") || "").trim().toLowerCase();
    const senha = String(fd.get("senha") || "");
    const telefone = normalizarTelefone(String(fd.get("telefone") || ""));

    if (!nome) return { ok: false, msg: "Informe o nome." };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, msg: "E-mail inválido." };
    if (senha.length < 8) return { ok: false, msg: "A senha precisa ter pelo menos 8 caracteres." };
    if (!telefone) return { ok: false, msg: "WhatsApp inválido. Ex.: (51) 99999-9999" };

    const db = createAdminClient();
    const { data, error } = await db.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome },
    });
    if (error || !data.user) {
      const jaExiste = error?.message?.toLowerCase().includes("already");
      return { ok: false, msg: jaExiste ? "Já existe um usuário com esse e-mail." : error?.message ?? "Erro ao criar usuário." };
    }

    const { data: ultimo } = await db
      .from("profiles")
      .select("ordem_roleta")
      .eq("role", "corretor")
      .order("ordem_roleta", { ascending: false })
      .limit(1)
      .maybeSingle();

    // o trigger já criou o perfil; aqui completa os dados
    const { error: erroPerfil } = await db.from("profiles").upsert({
      id: data.user.id,
      nome,
      email,
      telefone_whatsapp: telefone,
      role: "corretor",
      ativo: true,
      pausado_roleta: false,
      ordem_roleta: (ultimo?.ordem_roleta ?? 0) + 1,
    });
    if (erroPerfil) return { ok: false, msg: erroPerfil.message };

    revalidar();
    return { ok: true, msg: `${nome} foi cadastrado. Passe o e-mail e a senha para ele entrar.` };
  } catch (e) {
    return { ok: false, msg: e instanceof Error ? e.message : "Erro ao criar corretor." };
  }
}

/** Troca a senha de um corretor (esqueceu a senha). */
export async function redefinirSenha(_e: EstadoForm, fd: FormData): Promise<EstadoForm> {
  try {
    await exigirAdmin();
    const id = String(fd.get("id") || "");
    const senha = String(fd.get("senha") || "");
    if (senha.length < 8) return { ok: false, msg: "A senha precisa ter pelo menos 8 caracteres." };
    const db = createAdminClient();
    const { error } = await db.auth.admin.updateUserById(id, { password: senha });
    if (error) return { ok: false, msg: error.message };
    return { ok: true, msg: "Senha alterada." };
  } catch (e) {
    return { ok: false, msg: e instanceof Error ? e.message : "Erro ao alterar senha." };
  }
}

// ---------------------------------------------------------------------
// Empreendimentos
// ---------------------------------------------------------------------

export async function salvarEmpreendimento(_e: EstadoForm, fd: FormData): Promise<EstadoForm> {
  try {
    const { supabase } = await exigirAdmin();
    const id = String(fd.get("id") || "");
    const nome = String(fd.get("nome") || "").trim();
    const cidade = String(fd.get("cidade") || "").trim();
    if (!nome || !cidade) return { ok: false, msg: "Informe nome e cidade." };

    const num = (k: string) => {
      const v = String(fd.get(k) || "").replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
      return v ? Number(v) : null;
    };
    const faixas = fd
      .getAll("faixas")
      .map((f) => Number(f))
      .filter((f) => f >= 1 && f <= 4);
    const formularios = String(fd.get("meta_form_ids") || "")
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const dados = {
      nome,
      cidade,
      bairro: String(fd.get("bairro") || "").trim() || null,
      construtora: String(fd.get("construtora") || "").trim() || null,
      valor_min: num("valor_min"),
      valor_max: num("valor_max"),
      faixas_mcmv: faixas,
      meta_form_ids: formularios,
      quartos: String(fd.get("quartos") || "").trim() || null,
      descricao: String(fd.get("descricao") || "").trim().slice(0, 600) || null,
      destaques: String(fd.get("destaques") || "")
        .split("\n")
        .map((d) => d.replace(/^[-•*\s]+/, "").trim())
        .filter(Boolean)
        .slice(0, 8),
      mostrar_no_site: fd.get("mostrar_no_site") === "on",
    };

    const { error } = id
      ? await supabase.from("empreendimentos").update(dados).eq("id", id)
      : await supabase.from("empreendimentos").insert(dados);
    if (error) return { ok: false, msg: error.message };

    revalidar();
    revalidatePath("/leads");
    return { ok: true, msg: id ? "Empreendimento atualizado." : "Empreendimento cadastrado." };
  } catch (e) {
    return { ok: false, msg: e instanceof Error ? e.message : "Erro ao salvar." };
  }
}

export async function alternarEmpreendimento(id: string, ativo: boolean) {
  const { supabase } = await exigirAdmin();
  const { error } = await supabase.from("empreendimentos").update({ ativo }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidar();
}

// ---------------------------------------------------------------------
// Fotos dos empreendimentos (site)
// ---------------------------------------------------------------------

const BUCKET = "empreendimentos";

async function fotosAtuais(id: string) {
  const db = createAdminClient();
  const { data } = await db.from("empreendimentos").select("fotos").eq("id", id).single();
  return { db, fotos: ((data?.fotos as string[] | null) ?? []).slice() };
}

/** Recebe uma foto (já reduzida no navegador) e adiciona ao empreendimento. */
export async function enviarFotoEmpreendimento(id: string, fd: FormData): Promise<{ ok: boolean; erro?: string }> {
  try {
    await exigirAdmin();
    const arquivo = fd.get("foto");
    if (!(arquivo instanceof File) || arquivo.size === 0) return { ok: false, erro: "Escolha uma foto." };
    if (arquivo.size > 4 * 1024 * 1024) return { ok: false, erro: "Foto muito grande (máx. 4 MB)." };
    if (!arquivo.type.startsWith("image/")) return { ok: false, erro: "O arquivo precisa ser uma imagem." };

    const { db, fotos } = await fotosAtuais(id);
    if (fotos.length >= 12) return { ok: false, erro: "Limite de 12 fotos por empreendimento." };

    const ext = arquivo.type === "image/png" ? "png" : arquivo.type === "image/webp" ? "webp" : "jpg";
    const caminho = `${id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: erroEnvio } = await db.storage
      .from(BUCKET)
      .upload(caminho, Buffer.from(await arquivo.arrayBuffer()), { contentType: arquivo.type, cacheControl: "31536000" });
    if (erroEnvio) return { ok: false, erro: erroEnvio.message };

    const url = db.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;
    const { error } = await db.from("empreendimentos").update({ fotos: [...fotos, url] }).eq("id", id);
    if (error) return { ok: false, erro: error.message };
    revalidar();
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Erro ao enviar a foto." };
  }
}

export async function removerFotoEmpreendimento(id: string, url: string): Promise<{ ok: boolean; erro?: string }> {
  try {
    await exigirAdmin();
    const { db, fotos } = await fotosAtuais(id);
    const marcador = `/object/public/${BUCKET}/`;
    const i = url.indexOf(marcador);
    if (i >= 0) await db.storage.from(BUCKET).remove([decodeURIComponent(url.slice(i + marcador.length))]);
    const { error } = await db.from("empreendimentos").update({ fotos: fotos.filter((f) => f !== url) }).eq("id", id);
    if (error) return { ok: false, erro: error.message };
    revalidar();
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Erro ao remover." };
  }
}

/** Coloca a foto como capa (primeira da lista). */
export async function definirCapaEmpreendimento(id: string, url: string): Promise<{ ok: boolean; erro?: string }> {
  try {
    await exigirAdmin();
    const { db, fotos } = await fotosAtuais(id);
    if (!fotos.includes(url)) return { ok: false, erro: "Foto não encontrada." };
    const { error } = await db.from("empreendimentos").update({ fotos: [url, ...fotos.filter((f) => f !== url)] }).eq("id", id);
    if (error) return { ok: false, erro: error.message };
    revalidar();
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Erro ao salvar." };
  }
}
