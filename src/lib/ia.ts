import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * A IA só atende quando está ligada nas Configurações E o WhatsApp e a chave
 * da Anthropic estão configurados. Sem isso, os leads entram com a IA desligada.
 */
export async function iaPodeAtender(db: SupabaseClient): Promise<boolean> {
  if (!process.env.WHATSAPP_API_URL || !process.env.ANTHROPIC_API_KEY) return false;
  const { data } = await db.from("configuracoes").select("ia_ativa_global").eq("id", 1).single();
  return Boolean(data?.ia_ativa_global);
}
