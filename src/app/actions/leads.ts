"use server";

import { revalidatePath } from "next/cache";
import { createClient, getUsuarioAtual } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enviarTexto } from "@/lib/whatsapp";
import { enviarPush } from "@/lib/push";
import { SALA_PROSPERA, appUrl, calcularFaixa, deHorarioBrasilia, formatarHora, formatarTelefone, linkWhatsApp } from "@/lib/utils";
import type { EtapaFunil, Lead } from "@/types/database";

export interface ResultadoAcao {
  ok: boolean;
  erro?: string;
}

export interface EstadoForm {
  ok: boolean;
  msg: string | null;
}

const ETAPAS_VALIDAS: EtapaFunil[] = [
  "novo_lead",
  "triagem_ia",
  "em_atendimento",
  "simulacao_caixa",
  "visita_agendada",
  "aprovado",
  "perdido",
];

function revalidarLead(leadId: string) {
  revalidatePath("/funil");
  revalidatePath("/");
  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
}

/** Botão "Assumir Lead": desliga a IA e marca como aceito (função no banco). */
export async function assumirLead(leadId: string): Promise<ResultadoAcao> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("assumir_lead", { p_lead_id: leadId });
  if (error) return { ok: false, erro: error.message };
  revalidarLead(leadId);
  return { ok: true };
}

/** Move o card no funil. Para "perdido", o motivo é obrigatório. */
export async function moverEtapa(leadId: string, etapa: EtapaFunil, motivoPerda?: string): Promise<ResultadoAcao> {
  if (!ETAPAS_VALIDAS.includes(etapa)) return { ok: false, erro: "Etapa inválida." };
  if (etapa === "perdido" && !motivoPerda?.trim()) return { ok: false, erro: "Informe o motivo da perda." };

  const supabase = await createClient();
  const dados: Record<string, unknown> = { etapa };
  dados.motivo_perda = etapa === "perdido" ? motivoPerda!.trim().slice(0, 300) : null;

  const { error } = await supabase.from("leads").update(dados).eq("id", leadId);
  if (error) return { ok: false, erro: error.message };
  revalidarLead(leadId);
  return { ok: true };
}

/** Liga ou desliga a IA só para este lead. */
export async function alternarIALead(leadId: string, ligar: boolean): Promise<ResultadoAcao> {
  const { supabase, user } = await getUsuarioAtual();
  const { error } = await supabase.from("leads").update({ ia_ativa: ligar }).eq("id", leadId);
  if (error) return { ok: false, erro: error.message };

  // histórico é só leitura para o corretor: grava como sistema
  const db = createAdminClient();
  await db.from("lead_historico").insert({
    lead_id: leadId,
    tipo: "ia_desativada",
    detalhes: { ia_ativa: ligar },
    created_by: user.id,
  });

  revalidarLead(leadId);
  return { ok: true };
}

/** Edita dados de contato e da triagem MCMV. A faixa é recalculada pela renda. */
export async function salvarDadosLead(_e: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const leadId = String(fd.get("id") || "");
  const supabase = await createClient();

  const num = (k: string) => {
    const v = String(fd.get(k) ?? "")
      .replace(/\./g, "")
      .replace(",", ".")
      .replace(/[^\d.]/g, "");
    return v ? Number(v) : null;
  };
  const tri = (k: string) => {
    const v = String(fd.get(k) ?? "");
    return v === "sim" ? true : v === "nao" ? false : null;
  };

  const renda = num("renda_familiar");
  const dados = {
    nome: String(fd.get("nome") || "").trim() || "Sem nome",
    email: String(fd.get("email") || "").trim() || null,
    cidade: String(fd.get("cidade") || "").trim() || null,
    empreendimento_id: String(fd.get("empreendimento_id") || "") || null,
    renda_familiar: renda,
    faixa_mcmv: calcularFaixa(renda),
    fgts_saldo: num("fgts_saldo"),
    valor_entrada: num("valor_entrada"),
    possui_restricao_cpf: tri("possui_restricao_cpf"),
    possui_imovel: tri("possui_imovel"),
  };

  const { error } = await supabase.from("leads").update(dados).eq("id", leadId);
  if (error) return { ok: false, msg: error.message };

  revalidarLead(leadId);
  return { ok: true, msg: "Dados salvos." };
}

export async function adicionarNota(_e: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { supabase, user } = await getUsuarioAtual();
  const leadId = String(fd.get("lead_id") || "");
  const conteudo = String(fd.get("conteudo") || "").trim();
  if (!conteudo) return { ok: false, msg: "Escreva a nota." };

  const { error } = await supabase.from("lead_notas").insert({ lead_id: leadId, conteudo: conteudo.slice(0, 4000), autor_id: user.id });
  if (error) return { ok: false, msg: error.message };

  revalidatePath(`/leads/${leadId}`);
  return { ok: true, msg: null };
}

export async function excluirNota(notaId: string, leadId: string): Promise<ResultadoAcao> {
  const supabase = await createClient();
  const { error } = await supabase.from("lead_notas").delete().eq("id", notaId);
  if (error) return { ok: false, erro: error.message };
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

/** Gestor passa o lead para um corretor específico (fora da roleta). */
export async function reatribuirLead(leadId: string, corretorId: string): Promise<ResultadoAcao> {
  const { isAdmin, user } = await getUsuarioAtual();
  if (!isAdmin) return { ok: false, erro: "Apenas o gestor pode reatribuir." };

  const db = createAdminClient();
  const [{ data: leadData }, { data: corretor }, { data: config }] = await Promise.all([
    db.from("leads").select("*").eq("id", leadId).single(),
    db.from("profiles").select("*").eq("id", corretorId).single(),
    db.from("configuracoes").select("tempo_limite_aceite_min").eq("id", 1).single(),
  ]);
  const lead = leadData as Lead | null;
  if (!lead || !corretor) return { ok: false, erro: "Lead ou corretor não encontrado." };

  const minutos = config?.tempo_limite_aceite_min ?? 10;
  const { error } = await db
    .from("leads")
    .update({
      corretor_id: corretorId,
      status_aceite: "pendente",
      atribuido_em: new Date().toISOString(),
      prazo_aceite: new Date(Date.now() + minutos * 60_000).toISOString(),
      aceito_em: null,
      aceito_no_prazo: null,
    })
    .eq("id", leadId);
  if (error) return { ok: false, erro: error.message };

  await db.from("lead_historico").insert({
    lead_id: leadId,
    tipo: "reatribuicao_manual",
    de_corretor_id: lead.corretor_id,
    para_corretor_id: corretorId,
    created_by: user.id,
  });

  await enviarPush([corretorId], {
    titulo: "📌 O gestor passou um lead para você",
    corpo: `${lead.nome}. Assuma em até ${minutos} min.`,
    url: appUrl(`/leads/${leadId}`),
    tag: `lead-${leadId}`,
    insistente: true,
  });

  if (corretor.telefone_whatsapp) {
    await enviarTexto(
      corretor.telefone_whatsapp,
      `📌 *O gestor passou um lead para você*\n\n👤 *${lead.nome}*\n📱 ${formatarTelefone(lead.telefone)}\n\n⏱️ Assuma em até ${minutos} min: ${appUrl(`/leads/${leadId}`)}\n💬 ${linkWhatsApp(lead.telefone)}`
    );
  }

  revalidarLead(leadId);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Visita agendada
// ---------------------------------------------------------------------

export interface ResultadoVisita extends ResultadoAcao {
  aviso?: string;
}

/** Move para "Visita agendada" gravando data, hora e local. Avisa (sem bloquear) se a sala já tiver visita perto do horário. */
export async function agendarVisita(leadId: string, dataHora: string, local: string): Promise<ResultadoVisita> {
  const quando = deHorarioBrasilia(dataHora);
  if (!quando) return { ok: false, erro: "Informe a data e o horário da visita." };
  const lugar = local.trim().slice(0, 200) || SALA_PROSPERA;

  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({ etapa: "visita_agendada", visita_agendada_em: quando, visita_local: lugar, motivo_perda: null })
    .eq("id", leadId);
  if (error) return { ok: false, erro: error.message };

  let aviso: string | undefined;
  if (lugar === SALA_PROSPERA) {
    const t = new Date(quando).getTime();
    const { data } = await supabase.rpc("agenda_visitas", {
      p_de: new Date(t - 60 * 60_000 + 1).toISOString(),
      p_ate: new Date(t + 60 * 60_000).toISOString(),
    });
    const outras = ((data ?? []) as { lead_id: string; visita_em: string; local: string; corretor: string | null }[]).filter(
      (v) => v.lead_id !== leadId && v.local === SALA_PROSPERA
    );
    if (outras.length) {
      aviso = `Atenção: a sala já tem visita às ${outras.map((v) => `${formatarHora(v.visita_em)}${v.corretor ? ` (${v.corretor})` : ""}`).join(", ")}.`;
    }
  }

  revalidarLead(leadId);
  return { ok: true, aviso };
}

// ---------------------------------------------------------------------
// Lembrete de retorno (um por lead; o novo substitui o anterior)
// ---------------------------------------------------------------------

export async function agendarRetorno(leadId: string, dataHora: string, nota: string): Promise<ResultadoAcao> {
  const quando = deHorarioBrasilia(dataHora);
  if (!quando) return { ok: false, erro: "Escolha quando quer ser lembrado." };
  if (new Date(quando).getTime() < Date.now() - 60_000) return { ok: false, erro: "Esse horário já passou." };

  const supabase = await createClient();
  const { data: lead } = await supabase.from("leads").select("corretor_id").eq("id", leadId).maybeSingle();
  if (!lead) return { ok: false, erro: "Lead não encontrado." };
  if (!lead.corretor_id) return { ok: false, erro: "Este lead ainda não tem corretor para receber o lembrete." };

  const { error } = await supabase
    .from("leads")
    .update({ retorno_em: quando, retorno_nota: nota.trim().slice(0, 300) || null, retorno_avisado_em: null })
    .eq("id", leadId);
  if (error) return { ok: false, erro: error.message };
  revalidarLead(leadId);
  return { ok: true };
}

export async function concluirRetorno(leadId: string): Promise<ResultadoAcao> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({ retorno_em: null, retorno_nota: null, retorno_avisado_em: null })
    .eq("id", leadId);
  if (error) return { ok: false, erro: error.message };
  revalidarLead(leadId);
  return { ok: true };
}
