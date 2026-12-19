"use server";

import webpush from "web-push";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enviarPush, erroConfiguracaoPush, pushConfigurado } from "@/lib/push";
import { appUrl } from "@/lib/utils";

export interface InscricaoPush {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Guarda o aparelho do usuário logado para receber notificações. */
export async function salvarInscricao(inscricao: InscricaoPush, userAgent: string) {
  const { user } = await getUsuarioAtual();
  if (!inscricao?.endpoint || !inscricao.keys?.p256dh || !inscricao.keys?.auth) {
    return { ok: false, erro: "Inscrição inválida." };
  }

  const db = createAdminClient();
  const { error } = await db.from("push_inscricoes").upsert(
    {
      user_id: user.id,
      endpoint: inscricao.endpoint,
      p256dh: inscricao.keys.p256dh,
      auth: inscricao.keys.auth,
      user_agent: userAgent.slice(0, 300),
    },
    { onConflict: "endpoint" }
  );
  if (error) {
    const semTabela = error.code === "42P01" || error.message.includes("push_inscricoes");
    return {
      ok: false,
      erro: semTabela ? "Falta criar a tabela de notificações: rode o arquivo notificacoes.sql no Supabase." : error.message,
    };
  }
  return { ok: true };
}

export async function removerInscricao(endpoint: string) {
  const { user } = await getUsuarioAtual();
  const db = createAdminClient();
  await db.from("push_inscricoes").delete().eq("endpoint", endpoint).eq("user_id", user.id);
  return { ok: true };
}

export async function enviarTeste() {
  const { user, profile } = await getUsuarioAtual();
  if (!pushConfigurado()) return { ok: false, erro: erroConfiguracaoPush() ?? "Notificações não configuradas." };
  const n = await enviarPush([user.id], {
    titulo: "🔔 Notificações ativadas",
    corpo: `Tudo certo, ${profile.nome.split(" ")[0]}! Você vai ser avisado quando chegar lead novo.`,
    url: appUrl("/funil"),
    tag: "teste",
  });
  return n > 0 ? { ok: true } : { ok: false, erro: "Nenhum aparelho recebeu. Tente desativar e ativar de novo." };
}

/** Gera as chaves VAPID (só o gestor). Elas aparecem só na tela dele. */
export async function gerarChavesNotificacao() {
  const { isAdmin } = await getUsuarioAtual();
  if (!isAdmin) return { ok: false as const, erro: "Apenas o gestor." };
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  return { ok: true as const, publica: publicKey, privada: privateKey };
}
