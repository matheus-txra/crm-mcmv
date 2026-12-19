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
