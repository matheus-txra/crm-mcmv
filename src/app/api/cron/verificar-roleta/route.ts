import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { distribuirLead } from "@/lib/roleta";
import { enviarPush } from "@/lib/push";
import { appUrl } from "@/lib/utils";
import type { Lead } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Repasse automático da roleta.
 * - Vercel Cron chama com o cabeçalho "Authorization: Bearer <CRON_SECRET>".
 * - Agendadores externos (cron-job.org etc.) podem chamar
 *   /api/cron/verificar-roleta?secret=<CRON_SECRET>
 */
function autorizado(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization");
  return header === `Bearer ${secret}` || req.nextUrl.searchParams.get("secret") === secret;
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) {
    return new NextResponse("Não autorizado", { status: 401 });
  }

  const db = createAdminClient();
  const inicio = Date.now();
  const resultado = { retornos_avisados: 0, repassados: 0, sem_alternativa: 0, sem_corretor_distribuidos: 0, erros: [] as string[] };

  // 1) Leads com prazo de aceite vencido → próximo corretor
  const { data: vencidos, error } = await db.rpc("leads_aceite_vencido", { p_limite: 50 });
  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 });
  }

  for (const lead of (vencidos ?? []) as Lead[]) {
    if (Date.now() - inicio > 50_000) break; // margem antes do limite da função
    try {
      const novo = await distribuirLead(lead.id, "repasse", lead.corretor_id);
      if (novo) resultado.repassados++;
      else resultado.sem_alternativa++;
    } catch (e) {
      resultado.erros.push(`${lead.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 2) Leads que chegaram quando todos estavam pausados → tenta de novo
  const { data: semCorretor } = await db
    .from("leads")
    .select("id")
    .eq("status_aceite", "sem_corretor")
    .not("etapa", "in", "(aprovado,perdido)")
    .order("created_at", { ascending: true })
    .limit(20);

  for (const lead of semCorretor ?? []) {
    if (Date.now() - inicio > 50_000) break;
    try {
      const novo = await distribuirLead(lead.id, "atribuicao", null, false);
      if (novo) resultado.sem_corretor_distribuidos++;
      else break; // continua sem ninguém disponível
    } catch (e) {
      resultado.erros.push(`${lead.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 3) Lembretes de retorno que chegaram na hora → notificação para o corretor do lead
  const { data: retornos } = await db
    .from("leads")
    .select("id, nome, corretor_id, retorno_em, retorno_nota")
    .not("retorno_em", "is", null)
    .is("retorno_avisado_em", null)
    .lte("retorno_em", new Date().toISOString())
    .limit(50);

  for (const r of retornos ?? []) {
    try {
      // marca antes de enviar: se duas chamadas rodarem juntas, só uma avisa
      const { data: marcado } = await db
        .from("leads")
        .update({ retorno_avisado_em: new Date().toISOString() })
        .eq("id", r.id)
        .is("retorno_avisado_em", null)
        .select("id");
      if (!marcado?.length || !r.corretor_id) continue;

      await enviarPush([r.corretor_id], {
        titulo: `⏰ Hora de retornar para ${r.nome}`,
        corpo: r.retorno_nota || "Toque para abrir o lead.",
        url: appUrl(`/leads/${r.id}`),
        tag: `retorno-${r.id}`,
        insistente: true,
        acoes: [
          { action: "feito", title: "Feito" },
          { action: "reagendar", title: "Reagendar" },
        ],
        dados: { leadId: r.id },
      });
      resultado.retornos_avisados++;
    } catch (e) {
      resultado.erros.push(`retorno ${r.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return NextResponse.json({ ok: true, ...resultado, ms: Date.now() - inicio });
}
