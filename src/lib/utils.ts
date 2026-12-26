import { clsx, type ClassValue } from "clsx";
import type { EtapaFunil } from "@/types/database";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

// ---------------------------------------------------------------------
// Telefone
// ---------------------------------------------------------------------

/**
 * Normaliza qualquer telefone brasileiro para o formato canônico do banco:
 * só dígitos, 55 + DDD + número com 9 dígitos no celular.
 * Ex.: "(51) 99912-7779" -> "5551999127779"
 *
 * O WhatsApp às vezes entrega celulares antigos SEM o nono dígito
 * (555199127779). Aqui o 9 é reinserido para o mesmo cliente não virar
 * dois leads diferentes (um vindo da Meta e outro do WhatsApp).
 */
export function normalizarTelefone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = String(raw).split("@")[0].replace(/\D/g, "");
  if (!d) return null;

  d = d.replace(/^0+/, ""); // 0 51 9... -> 51 9...

  // sem DDI: 10 (fixo/celular antigo) ou 11 dígitos (celular)
  if (d.length === 10 || d.length === 11) d = "55" + d;

  if (d.startsWith("55")) {
    // 55 + DDD(2) + 8 dígitos começando com 6-9 = celular sem o nono dígito
    if (d.length === 12 && /^[6-9]$/.test(d[4])) {
      d = d.slice(0, 4) + "9" + d.slice(4);
    }
  }

  if (d.length < 10 || d.length > 15) return null;
  return d;
}

/** Link wa.me para abrir a conversa no WhatsApp. */
export function linkWhatsApp(telefone: string, texto?: string) {
  const base = `https://wa.me/${telefone.replace(/\D/g, "")}`;
  return texto ? `${base}?text=${encodeURIComponent(texto)}` : base;
}

/** (51) 99912-7779 */
export function formatarTelefone(telefone: string | null | undefined) {
  if (!telefone) return "—";
  const d = telefone.replace(/\D/g, "");
  const local = d.startsWith("55") ? d.slice(2) : d;
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return telefone;
}

// ---------------------------------------------------------------------
// Dinheiro e datas
// ---------------------------------------------------------------------

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function formatarMoeda(valor: number | null | undefined) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return "—";
  return moeda.format(Number(valor));
}

export function formatarDataHora(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "há 5 min", "há 2 h", "há 3 d" */
export function tempoRelativo(iso: string | null | undefined) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.round(h / 24)} d`;
}

/** Minutos restantes até o prazo (negativo = estourado). */
export function minutosRestantes(iso: string | null | undefined) {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 60000);
}

export function primeiroNome(nome: string | null | undefined) {
  if (!nome) return "";
  const n = nome.trim().split(/\s+/)[0] ?? "";
  return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function aleatorioEntre(min: number, max: number) {
  return Math.floor(min + Math.random() * (max - min + 1));
}

// ---------------------------------------------------------------------
// Funil
// ---------------------------------------------------------------------

export const ETAPAS: { id: EtapaFunil; label: string; cor: string }[] = [
  { id: "novo_lead", label: "Novo Lead", cor: "bg-sky-500" },
  { id: "triagem_ia", label: "Triagem IA", cor: "bg-violet-500" },
  { id: "em_atendimento", label: "Em Atendimento", cor: "bg-amber-500" },
  { id: "simulacao_caixa", label: "Simulação Caixa", cor: "bg-orange-500" },
  { id: "visita_agendada", label: "Visita Agendada", cor: "bg-teal-500" },
  { id: "aprovado", label: "Aprovado", cor: "bg-emerald-600" },
  { id: "perdido", label: "Perdido", cor: "bg-slate-400" },
];

export function labelEtapa(etapa: EtapaFunil) {
  return ETAPAS.find((e) => e.id === etapa)?.label ?? etapa;
}

// ---------------------------------------------------------------------
// Faixas MCMV
// ---------------------------------------------------------------------

/**
 * Limites de renda bruta familiar mensal de cada faixa (área urbana).
 * Ficam na variável MCMV_LIMITES_FAIXAS porque o governo muda esses valores.
 * CONFIRME OS VALORES ATUAIS COM A CAIXA antes de usar em produção.
 */
export function limitesFaixas(): number[] {
  const raw = process.env.MCMV_LIMITES_FAIXAS || "3200,5000,9600,13000";
  const nums = raw.split(",").map((v) => Number(v.trim())).filter((n) => n > 0);
  return nums.length === 4 ? nums : [3200, 5000, 9600, 13000];
}

/** Faixa 1 a 4 pela renda; null se acima do teto do programa. */
export function calcularFaixa(renda: number | null | undefined): number | null {
  if (renda === null || renda === undefined || renda <= 0) return null;
  const limites = limitesFaixas();
  for (let i = 0; i < limites.length; i++) {
    if (renda <= limites[i]) return i + 1;
  }
  return null;
}

export function appUrl(path = "") {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}

// ---------------------------------------------------------------------
// Horário de Brasília (o servidor roda em UTC)
// ---------------------------------------------------------------------

/** "2026-12-26T14:30" digitado no horário de Brasília -> ISO (UTC). */
export function deHorarioBrasilia(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const v = valor.length === 16 ? `${valor}:00` : valor;
  const d = new Date(`${v}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO -> "2026-12-26T14:30" no horário de Brasília (para inputs datetime-local). */
export function paraHorarioBrasilia(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() - 3 * 3600_000);
  return d.toISOString().slice(0, 16);
}

/** "sáb 26/12 às 14:30" */
export function formatarDiaHora(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit" });
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  return `${dia.replace(".", "").replace(",", "")} às ${hora}`;
}

export function formatarHora(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
}

export const SALA_PROSPERA = "Sala da Prospera";
