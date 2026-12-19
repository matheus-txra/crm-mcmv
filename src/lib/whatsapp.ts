import "server-only";
import { normalizarTelefone } from "@/lib/utils";

/**
 * Cliente REST genérico de WhatsApp (conexão por QR Code).
 * Provedores suportados: Evolution API (v2), Uazapi (v2) e Z-API.
 * Troque de provedor só mudando WHATSAPP_PROVIDER no .env.
 */

type Provedor = "evolution" | "uazapi" | "zapi";

function provedor(): Provedor {
  const p = (process.env.WHATSAPP_PROVIDER || "evolution").toLowerCase();
  if (p === "uazapi" || p === "zapi") return p;
  return "evolution";
}

function baseUrl() {
  const url = process.env.WHATSAPP_API_URL;
  if (!url) throw new Error("WHATSAPP_API_URL não configurada.");
  return url.replace(/\/$/, "");
}

export interface EnvioResultado {
  ok: boolean;
  messageId: string | null;
  erro?: string;
}

/** Envia texto simples. Nunca lança erro: devolve ok=false para não derrubar o webhook. */
export async function enviarTexto(telefone: string, texto: string): Promise<EnvioResultado> {
  const numero = normalizarTelefone(telefone);
  if (!numero) return { ok: false, messageId: null, erro: "Telefone inválido" };

  if (!process.env.WHATSAPP_API_URL) {
    // WhatsApp ainda não configurado: o CRM segue funcionando, só não envia mensagens.
    return { ok: false, messageId: null, erro: "WhatsApp não configurado" };
  }

  const key = process.env.WHATSAPP_API_KEY || "";
  const instancia = process.env.WHATSAPP_INSTANCE_NAME || "";
  const p = provedor();

  let url: string;
  let headers: Record<string, string> = { "Content-Type": "application/json" };
  let body: Record<string, unknown>;

  if (p === "evolution") {
    url = `${baseUrl()}/message/sendText/${encodeURIComponent(instancia)}`;
    headers = { ...headers, apikey: key };
    body = { number: numero, text: texto };
  } else if (p === "uazapi") {
    url = `${baseUrl()}/send/text`;
    headers = { ...headers, token: key };
    body = { number: numero, text: texto };
  } else {
    // Z-API: WHATSAPP_API_URL já contém /instances/{id}/token/{token}
    url = `${baseUrl()}/send-text`;
    headers = { ...headers, "Client-Token": key };
    body = { phone: numero, message: texto };
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    const json: any = await res.json().catch(() => ({}));

    if (!res.ok) {
      const erro = `HTTP ${res.status}: ${JSON.stringify(json).slice(0, 300)}`;
      console.error("[whatsapp] falha no envio", erro);
      return { ok: false, messageId: null, erro };
    }

    const messageId: string | null =
      json?.key?.id ?? // Evolution
      json?.messageid ?? json?.id ?? // Uazapi
      json?.messageId ?? json?.zaapId ?? // Z-API
      null;

    return { ok: true, messageId };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    console.error("[whatsapp] erro de rede", erro);
    return { ok: false, messageId: null, erro };
  }
}

// ---------------------------------------------------------------------
// Webhook de entrada
// ---------------------------------------------------------------------

export interface MensagemRecebida {
  telefone: string;
  texto: string;
  messageId: string | null;
  nomeContato: string | null;
}

function textoDaMensagemEvolution(msg: any): string | null {
  if (!msg) return null;
  return (
    msg.conversation ??
    msg.extendedTextMessage?.text ??
    msg.imageMessage?.caption ??
    msg.videoMessage?.caption ??
    msg.buttonsResponseMessage?.selectedDisplayText ??
    msg.listResponseMessage?.title ??
    (msg.audioMessage ? "[áudio]" : null) ??
    (msg.imageMessage ? "[imagem]" : null) ??
    (msg.documentMessage ? "[documento]" : null) ??
    null
  );
}

/**
 * Converte o payload de qualquer provedor num formato único.
 * Retorna null para o que deve ser ignorado: mensagens enviadas por nós,
 * grupos, status, eventos que não são mensagem.
 */
export function interpretarWebhook(payload: any): MensagemRecebida | null {
  if (!payload || typeof payload !== "object") return null;
  const p = provedor();

  // ---------------- Evolution API ----------------
  if (p === "evolution") {
    const evento = String(payload.event || "").toLowerCase().replace("_", ".");
    if (evento && evento !== "messages.upsert") return null;

    const data = Array.isArray(payload.data) ? payload.data[0] : payload.data;
    const key = data?.key;
    if (!key || key.fromMe) return null;

    let jid: string = key.remoteJid || "";
    if (jid.endsWith("@g.us") || jid === "status@broadcast") return null;
    if (jid.endsWith("@lid")) jid = key.remoteJidAlt || key.senderPn || data?.senderPn || "";

    const telefone = normalizarTelefone(jid);
    const texto = textoDaMensagemEvolution(data?.message);
    if (!telefone || !texto) return null;

    return { telefone, texto, messageId: key.id ?? null, nomeContato: data?.pushName ?? null };
  }

  // ---------------- Uazapi ----------------
  if (p === "uazapi") {
    const m = payload.message ?? payload;
    if (!m || m.fromMe || m.isGroup || payload.EventType === "messages_update") return null;

    const origem: string = m.sender_pn || m.chatid || m.sender || "";
    if (origem.endsWith("@g.us")) return null;

    const telefone = normalizarTelefone(origem);
    const texto: string | null = m.text ?? m.content?.text ?? (typeof m.content === "string" ? m.content : null);
    if (!telefone || !texto) return null;

    return { telefone, texto, messageId: m.messageid ?? m.id ?? null, nomeContato: m.senderName ?? null };
  }

  // ---------------- Z-API ----------------
  if (payload.fromMe || payload.isGroup || payload.isNewsletter) return null;
  if (payload.type && payload.type !== "ReceivedCallback") return null;

  const telefone = normalizarTelefone(payload.phone);
  const texto: string | null =
    payload.text?.message ??
    payload.image?.caption ??
    payload.buttonsResponseMessage?.message ??
    payload.listResponseMessage?.title ??
    (payload.audio ? "[áudio]" : null) ??
    null;
  if (!telefone || !texto) return null;

  return { telefone, texto, messageId: payload.messageId ?? null, nomeContato: payload.senderName ?? payload.chatName ?? null };
}
