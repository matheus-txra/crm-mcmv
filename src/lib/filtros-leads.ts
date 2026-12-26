import { ETAPAS } from "@/lib/utils";
import type { EtapaFunil } from "@/types/database";

export type FiltrosLeads = {
  q?: string;
  corretor?: string;
  etapa?: string;
  empreendimento?: string;
  faixa?: string;
  renda_min?: string;
  renda_max?: string;
  fgts?: string;
  sem_restricao?: string;
  pagina?: string;
};

function numero(v?: string) {
  if (!v) return null;
  const n = Number(v.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Aplica os filtros da tela de Leads numa consulta do Supabase (usado na lista e na exportação). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function aplicarFiltrosLeads<T extends { or: any; ilike: any; is: any; eq: any; gte: any; lte: any; gt: any }>(
  consulta: T,
  f: FiltrosLeads,
  isAdmin: boolean
): T {
  let c = consulta;
  const q = (f.q ?? "").trim().replace(/[,()%*]/g, " ").trim();
  if (q) {
    const digitos = q.replace(/\D/g, "");
    c = digitos.length >= 4 ? c.or(`nome.ilike.%${q}%,telefone.ilike.%${digitos}%`) : c.ilike("nome", `%${q}%`);
  }
  if (isAdmin && f.corretor) c = f.corretor === "nenhum" ? c.is("corretor_id", null) : c.eq("corretor_id", f.corretor);
  if (f.etapa && ETAPAS.some((e) => e.id === f.etapa)) c = c.eq("etapa", f.etapa as EtapaFunil);
  if (f.empreendimento) c = c.eq("empreendimento_id", f.empreendimento);
  if (f.faixa && ["1", "2", "3", "4"].includes(f.faixa)) c = c.eq("faixa_mcmv", Number(f.faixa));
  const rMin = numero(f.renda_min);
  const rMax = numero(f.renda_max);
  if (rMin) c = c.gte("renda_familiar", rMin);
  if (rMax) c = c.lte("renda_familiar", rMax);
  if (f.fgts === "sim") c = c.gt("fgts_saldo", 0);
  if (f.sem_restricao === "sim") c = c.eq("possui_restricao_cpf", false);
  return c;
}
