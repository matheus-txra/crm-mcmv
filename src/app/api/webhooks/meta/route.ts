import { iaPodeAtender } from "@/lib/ia";
import { NextResponse, after, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assinaturaMetaValida, buscarLeadMeta } from "@/lib/meta";
import { distribuirLead, enviarPrimeiraMensagemIA } from "@/lib/roleta";
import { enviarTexto } from "@/lib/whatsapp";
import { enviarPush, idsGestores } from "@/lib/push";
import { appUrl, formatarTelefone, normalizarTelefone } from "@/lib/utils";
import type { Lead } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// tempo para buscar o lead, distribuir e esperar o atraso humanizado da IA
export const maxDuration = 60;

// ---------------------------------------------------------------------
// GET: verificação do webhook (feita uma vez, ao cadastrar na Meta)
// ---------------------------------------------------------------------
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const mode = p.get("hub.mode");
  const token = p.get("hub.verify_token");
  const challenge = p.get("hub.challenge");

  if (mode === "subscribe" && token && token === process.env.META_VERIFY_TOKEN) {
    return new NextResponse(challenge ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Token inválido", { status: 403 });
}

// ---------------------------------------------------------------------
// POST: novo lead do formulário
// ---------------------------------------------------------------------
interface EventoLeadgen {
  leadgenId: string;
  formId: string | null;
  pageId: string | null;
  adId: string | null;
}

export async function POST(req: NextRequest) {
  const corpo = await req.text();

  if (!assinaturaMetaValida(corpo, req.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Assinatura inválida", { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(corpo);
  } catch {
    return new NextResponse("JSON inválido", { status: 400 });
  }

  const eventos: EventoLeadgen[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      if (change?.field !== "leadgen" || !change?.value?.leadgen_id) continue;
      eventos.push({
        leadgenId: String(change.value.leadgen_id),
        formId: change.value.form_id ? String(change.value.form_id) : null,
        pageId: change.value.page_id ? String(change.value.page_id) : entry?.id ? String(entry.id) : null,
        adId: change.value.ad_id ? String(change.value.ad_id) : null,
      });
    }
  }

  // Responde 200 na hora (a Meta reenvia se demorar) e processa em segundo plano.
  after(async () => {
    for (const ev of eventos) {
      try {
        await processarLead(ev);
      } catch (e) {
        console.error("[meta] erro ao processar lead", ev.leadgenId, e);
      }
    }
  });

  return NextResponse.json({ recebido: eventos.length });
}

async function processarLead(ev: EventoLeadgen) {
  const db = createAdminClient();

  // 1) Mesmo leadgen já processado (a Meta pode reenviar)
  const { data: jaExiste } = await db.from("leads").select("id").eq("meta_leadgen_id", ev.leadgenId).maybeSingle();
  if (jaExiste) return;

  // 2) Dados completos na Graph API
  const dados = await buscarLeadMeta(ev.leadgenId, ev);

  // Leads da ferramenta de teste da Meta vêm com textos fictícios
  // ("<test lead: dummy data for phone_number>"). Eles entram no CRM
  // marcados como teste, com um telefone fictício único, e a IA não é acionada.
  const ehTeste = Object.values(dados.respostas).some((v) => /test lead|dummy data/i.test(v));
  let telefone = normalizarTelefone(dados.telefone);
  if (!telefone && ehTeste) {
    telefone = "5500" + ev.leadgenId.replace(/\D/g, "").slice(-9).padStart(9, "0");
    dados.nome = "Lead de teste (Meta)";
    dados.email = null;
    dados.cidade = dados.cidade && !/dummy data/i.test(dados.cidade) ? dados.cidade : null;
  }

  if (!telefone) {
    console.warn("[meta] lead sem telefone válido", ev.leadgenId, dados.telefone);
    const aviso = `Lead da Meta sem telefone válido. Nome: ${dados.nome ?? "—"} · Telefone informado: ${dados.telefone ?? "—"}`;
    await enviarPush(await idsGestores(), {
      titulo: "⚠️ Lead sem telefone válido",
      corpo: aviso,
      url: appUrl("/leads"),
      tag: `sem-telefone-${ev.leadgenId}`,
    });
    const admin = process.env.ADMIN_WHATSAPP;
    if (admin) await enviarTexto(admin, `⚠️ ${aviso}\nID: ${ev.leadgenId}`);
    return;
  }

  // 3) Empreendimento ligado ao formulário
  let empreendimentoId: string | null = null;
  if (dados.formId) {
    const { data: emp } = await db
      .from("empreendimentos")
      .select("id")
      .contains("meta_form_ids", [dados.formId])
      .eq("ativo", true)
      .limit(1)
      .maybeSingle();
    empreendimentoId = emp?.id ?? null;
  }

  // 4) Duplicidade por telefone: não cria outro lead, avisa quem já atende
  const { data: existenteData } = await db.from("leads").select("*").eq("telefone", telefone).maybeSingle();
  const existente = existenteData as Lead | null;
  if (existente) {
    await db.from("lead_mensagens").insert({
      lead_id: existente.id,
      direcao: "entrada",
      autor: "sistema",
      conteudo: `Cliente preencheu novamente um formulário${dados.campaignName ? ` (campanha: ${dados.campaignName})` : ""}.`,
      metadados: { leadgen_id: ev.leadgenId, respostas: dados.respostas },
    });

    const aviso = `🔔 *${existente.nome}* (${formatarTelefone(telefone)}) preencheu outro formulário${dados.campaignName ? ` da campanha ${dados.campaignName}` : ""}.\n🔗 ${appUrl(`/leads/${existente.id}`)}`;
    let destino: string | null = null;
    if (existente.corretor_id) {
      const { data: c } = await db.from("profiles").select("telefone_whatsapp").eq("id", existente.corretor_id).single();
      destino = c?.telefone_whatsapp ?? null;
    }
    destino = destino || process.env.ADMIN_WHATSAPP || null;
    if (destino) await enviarTexto(destino, aviso);

    // lead perdido que voltou: reabre para a roleta
    if (existente.etapa === "perdido") {
      await db.from("leads").update({ etapa: "novo_lead", motivo_perda: null, ia_ativa: await iaPodeAtender(db) }).eq("id", existente.id);
      await distribuirLead(existente.id, "atribuicao");
    }
    return;
  }

  // 5) Cria o lead
  const { data: novo, error } = await db
    .from("leads")
    .insert({
      nome: dados.nome?.trim() || "Sem nome",
      telefone,
      email: dados.email,
      cidade: dados.cidade,
      origem: ehTeste ? "meta_teste" : "meta_ads",
      meta_leadgen_id: ev.leadgenId,
      meta_form_id: dados.formId,
      meta_page_id: dados.pageId,
      meta_ad_id: dados.adId,
      meta_ad_name: dados.adName,
      meta_campaign_name: dados.campaignName,
      meta_dados_brutos: { respostas: dados.respostas, bruto: dados.bruto },
      empreendimento_id: empreendimentoId,
      etapa: "novo_lead",
      ia_ativa: !ehTeste && (await iaPodeAtender(db)),
    })
    .select("id")
    .single();

  if (error) {
    // corrida: outro webhook criou o mesmo telefone/leadgen ao mesmo tempo
    if (error.code === "23505") return;
    throw new Error(`Erro ao salvar lead: ${error.message}`);
  }

  await db.from("lead_historico").insert({
    lead_id: novo.id,
    tipo: "criacao",
    detalhes: { origem: "meta_ads", campanha: dados.campaignName, formulario: dados.formId },
  });

  // 6) Roleta + notificações
  await distribuirLead(novo.id, "atribuicao");

  // 7) Primeira mensagem da IA com atraso humanizado
  if (!ehTeste) await enviarPrimeiraMensagemIA(novo.id);
}
