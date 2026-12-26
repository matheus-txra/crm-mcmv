import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Botão "Feito" da notificação de retorno (chamado pelo service worker, com o login do corretor). */
export async function POST(req: NextRequest) {
  const { leadId } = (await req.json().catch(() => ({}))) as { leadId?: string };
  if (!leadId) return NextResponse.json({ ok: false }, { status: 400 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return NextResponse.json({ ok: false }, { status: 401 });

  const { error } = await supabase
    .from("leads")
    .update({ retorno_em: null, retorno_nota: null, retorno_avisado_em: null })
    .eq("id", leadId);
  if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
