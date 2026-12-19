"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { EtapaFunil } from "@/types/database";

export interface ResultadoAcao {
  ok: boolean;
  erro?: string;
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

/** Botão "Assumir Lead": desliga a IA e marca como aceito (função no banco). */
export async function assumirLead(leadId: string): Promise<ResultadoAcao> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("assumir_lead", { p_lead_id: leadId });
  if (error) return { ok: false, erro: error.message };

  revalidatePath("/funil");
  revalidatePath("/");
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

/** Move o card no funil. Para "perdido", o motivo é obrigatório. */
export async function moverEtapa(leadId: string, etapa: EtapaFunil, motivoPerda?: string): Promise<ResultadoAcao> {
  if (!ETAPAS_VALIDAS.includes(etapa)) return { ok: false, erro: "Etapa inválida." };
  if (etapa === "perdido" && !motivoPerda?.trim()) return { ok: false, erro: "Informe o motivo da perda." };

  const supabase = await createClient();
  const dados: Record<string, unknown> = { etapa };
  if (etapa === "perdido") dados.motivo_perda = motivoPerda!.trim().slice(0, 300);
  else dados.motivo_perda = null;

  const { error } = await supabase.from("leads").update(dados).eq("id", leadId);
  if (error) return { ok: false, erro: error.message };

  revalidatePath("/funil");
  revalidatePath("/");
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}
