import "server-only";
import crypto from "node:crypto";

/** Valida a assinatura X-Hub-Signature-256 enviada pela Meta. */
export function assinaturaMetaValida(corpoBruto: string, assinatura: string | null): boolean {
  const secret = process.env.META_APP_SECRET;
  if (!secret) {
    console.warn("[meta] META_APP_SECRET não configurado: assinatura não verificada.");
    return true;
  }
  if (!assinatura?.startsWith("sha256=")) return false;

  const esperado = "sha256=" + crypto.createHmac("sha256", secret).update(corpoBruto, "utf8").digest("hex");
  const a = Buffer.from(esperado);
  const b = Buffer.from(assinatura);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface LeadMeta {
  leadgenId: string;
  formId: string | null;
  pageId: string | null;
  adId: string | null;
  adName: string | null;
  campaignName: string | null;
  nome: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  respostas: Record<string, string>;
  bruto: unknown;
}

const CAMPOS_NOME = ["full_name", "nome_completo", "nome", "name", "first_name"];
const CAMPOS_TELEFONE = ["phone_number", "telefone", "whatsapp", "celular", "phone", "numero_de_whatsapp"];
const CAMPOS_EMAIL = ["email", "e-mail", "e_mail"];
const CAMPOS_CIDADE = ["city", "cidade", "qual_cidade", "cidade_de_interesse"];

function chave(nome: string) {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function primeiroCampo(respostas: Record<string, string>, opcoes: string[]) {
  for (const o of opcoes) {
    if (respostas[o]) return respostas[o];
  }
  // campo personalizado que contém a palavra (ex.: "qual_seu_whatsapp")
  for (const o of opcoes) {
    const k = Object.keys(respostas).find((r) => r.includes(o));
    if (k) return respostas[k];
  }
  return null;
}

/** Busca os dados completos do lead na Graph API. */
export async function buscarLeadMeta(
  leadgenId: string,
  extras: { formId?: string | null; pageId?: string | null; adId?: string | null } = {}
): Promise<LeadMeta> {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) throw new Error("META_ACCESS_TOKEN não configurado.");
  const versao = process.env.META_GRAPH_VERSION || "v21.0";

  const campos = "id,created_time,field_data,ad_id,ad_name,campaign_name,form_id,platform";
  const url = `https://graph.facebook.com/${versao}/${encodeURIComponent(leadgenId)}?fields=${campos}&access_token=${encodeURIComponent(token)}`;

  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  const json: any = await res.json();

  if (!res.ok || json.error) {
    throw new Error(`Graph API: ${json?.error?.message || res.status}`);
  }

  const respostas: Record<string, string> = {};
  for (const f of json.field_data ?? []) {
    if (f?.name) respostas[chave(String(f.name))] = Array.isArray(f.values) ? f.values.join(", ") : "";
  }

  return {
    leadgenId,
    formId: json.form_id ?? extras.formId ?? null,
    pageId: extras.pageId ?? null,
    adId: json.ad_id ?? extras.adId ?? null,
    adName: json.ad_name ?? null,
    campaignName: json.campaign_name ?? null,
    nome: primeiroCampo(respostas, CAMPOS_NOME),
    telefone: primeiroCampo(respostas, CAMPOS_TELEFONE),
    email: primeiroCampo(respostas, CAMPOS_EMAIL),
    cidade: primeiroCampo(respostas, CAMPOS_CIDADE),
    respostas,
    bruto: json,
  };
}
