import "server-only";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export interface AvisoPush {
  titulo: string;
  corpo: string;
  url: string;
  /** Avisos com a mesma tag substituem o anterior (ex.: id do lead). */
  tag?: string;
  /** Fica na tela até a pessoa tocar (bom para lead novo). */
  insistente?: boolean;
  /** Botões da notificação (Android/Windows; o iPhone não mostra botões). */
  acoes?: { action: string; title: string }[];
  /** Dados extras para o service worker (ex.: id do lead). */
  dados?: Record<string, string>;
}

let configurado: boolean | null = null;
let erroConfig: string | null = null;

/** Motivo de as notificações não estarem configuradas (para mostrar na tela). */
export function erroConfiguracaoPush(): string | null {
  pushConfigurado();
  return erroConfig;
}

export function pushConfigurado(): boolean {
  if (configurado !== null) return configurado;
  const publica = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
  const privada = (process.env.VAPID_PRIVATE_KEY || "").trim();
  if (!publica || !privada) {
    erroConfig = "As chaves NEXT_PUBLIC_VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY não estão na Vercel (ou falta o Redeploy).";
    configurado = false;
    return false;
  }
  let contato = (process.env.VAPID_SUBJECT || "").trim();
  if (!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contato) && !/^https:\/\//.test(contato)) {
    contato = "mailto:contato@imobiliariaprospera.com.br";
  }
  try {
    webpush.setVapidDetails(contato, publica, privada);
    configurado = true;
    erroConfig = null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[push] chaves inválidas:", msg);
    erroConfig = msg.toLowerCase().includes("public")
      ? "A chave NEXT_PUBLIC_VAPID_PUBLIC_KEY está inválida. Confira se não foi trocada com a privada ou colada com espaço."
      : "A chave VAPID_PRIVATE_KEY está inválida. Confira se não foi trocada com a pública ou colada com espaço.";
    configurado = false;
  }
  return configurado;
}

/**
 * Envia notificação para todos os aparelhos dos usuários informados.
 * Nunca lança erro: falha de notificação não pode travar a roleta.
 */
export async function enviarPush(userIds: (string | null | undefined)[], aviso: AvisoPush): Promise<number> {
  const ids = Array.from(new Set(userIds.filter((x): x is string => !!x)));
  if (ids.length === 0 || !pushConfigurado()) return 0;

  try {
    const db = createAdminClient();
    const { data } = await db.from("push_inscricoes").select("id, endpoint, p256dh, auth").in("user_id", ids);
    if (!data?.length) return 0;

    const payload = JSON.stringify({
      title: aviso.titulo,
      body: aviso.corpo,
      url: aviso.url,
      tag: aviso.tag,
      requireInteraction: aviso.insistente ?? false,
      actions: aviso.acoes ?? [],
      extra: aviso.dados ?? {},
    });

    let enviados = 0;
    const expirados: string[] = [];

    await Promise.all(
      data.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 60 * 60, urgency: "high" }
          );
          enviados++;
        } catch (e: any) {
          // 404/410 = aparelho desinstalou ou revogou a permissão
          if (e?.statusCode === 404 || e?.statusCode === 410) expirados.push(s.id);
          else console.error("[push] falha", e?.statusCode, e?.body ?? e?.message);
        }
      })
    );

    if (expirados.length) await db.from("push_inscricoes").delete().in("id", expirados);
    if (enviados) {
      await db
        .from("push_inscricoes")
        .update({ ultimo_uso: new Date().toISOString() })
        .in(
          "id",
          data.filter((s) => !expirados.includes(s.id)).map((s) => s.id)
        );
    }
    return enviados;
  } catch (e) {
    console.error("[push] erro geral", e);
    return 0;
  }
}

/** Ids de todos os gestores ativos (recebem cópia dos avisos). */
export async function idsGestores(): Promise<string[]> {
  const db = createAdminClient();
  const { data } = await db.from("profiles").select("id").eq("role", "admin").eq("ativo", true);
  return (data ?? []).map((p) => p.id as string);
}
