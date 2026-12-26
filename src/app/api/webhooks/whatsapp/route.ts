import { iaPodeAtender } from "@/lib/ia";
import { NextResponse, after, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { interpretarWebhook, enviarTexto, type MensagemRecebida } from "@/lib/whatsapp";
import { triarLead } from "@/lib/claude";
import { avisarCorretorTriagem, distribuirLead, getConfiguracoes } from "@/lib/roleta";
import { calcularFaixa, sleep } from "@/lib/utils";
import type { Lead, LeadMensagem } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Espera o cliente terminar de digitar antes de responder (ele costuma
// mandar 2 ou 3 mensagens seguidas). Só a última mensagem gera resposta.
const ESPERA_AGRUPAR_MS = 8000;

export async function GET() {
  return NextResponse.json({ ok: true, servico: "webhook whatsapp" });
}

export async function POST(req: NextRequest) {
  const segredo = process.env.WHATSAPP_WEBHOOK_SECRET;
  if (segredo && req.nextUrl.searchParams.get("secret") !== segredo) {
    return new NextResponse("Não autorizado", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ ignorado: "json inválido" });
  }

  const msg = interpretarWebhook(payload);
  if (!msg) return NextResponse.json({ ignorado: true });

  after(async () => {
    try {
      await processarMensagem(msg);
    } catch (e) {
      console.error("[whatsapp] erro ao processar mensagem", e);
    }
  });

  return NextResponse.json({ recebido: true });
}

async function processarMensagem(msg: MensagemRecebida) {
  const db = createAdminClient();

  // 1) Ignora números da equipe (corretores e gestor falando com o número da IA)
  const admin = process.env.ADMIN_WHATSAPP;
  if (admin && msg.telefone === admin) return;
  const { data: equipe } = await db.from("profiles").select("id").eq("telefone_whatsapp", msg.telefone).limit(1);
  if (equipe && equipe.length > 0) return;

  // 2) Localiza ou cria o lead
  let { data: leadData } = await db.from("leads").select("*").eq("telefone", msg.telefone).maybeSingle();
  let criadoAgora = false;

  if (!leadData) {
    const { data: novo, error } = await db
      .from("leads")
      .insert({
        nome: msg.nomeContato?.trim() || "Contato WhatsApp",
        telefone: msg.telefone,
        origem: "whatsapp",
        etapa: "triagem_ia",
        ia_ativa: await iaPodeAtender(db),
        ia_primeira_msg_em: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) {
      if (error.code !== "23505") throw new Error(`Erro ao criar lead: ${error.message}`);
      ({ data: leadData } = await db.from("leads").select("*").eq("telefone", msg.telefone).single());
    } else {
      leadData = novo;
      criadoAgora = true;
      await db.from("lead_historico").insert({ lead_id: novo.id, tipo: "criacao", detalhes: { origem: "whatsapp" } });
    }
  }
  if (!leadData) return;
  let lead = leadData as Lead;

  // 3) Salva a mensagem (whatsapp_message_id único evita processar duplicado)
  const { data: salva, error: erroMsg } = await db
    .from("lead_mensagens")
    .insert({
      lead_id: lead.id,
      direcao: "entrada",
      autor: "lead",
      conteudo: msg.texto,
      whatsapp_message_id: msg.messageId,
    })
    .select("id, created_at")
    .single();

  if (erroMsg) {
    if (erroMsg.code === "23505") return; // webhook repetido
    throw new Error(`Erro ao salvar mensagem: ${erroMsg.message}`);
  }

  await db.from("leads").update({ ultima_msg_lead_em: salva.created_at }).eq("id", lead.id);

  if (criadoAgora) {
    await distribuirLead(lead.id, "atribuicao");
  }

  // 4) IA desligada (global ou porque o corretor assumiu): só registra
  const config = await getConfiguracoes();
  if (!config.ia_ativa_global || !lead.ia_ativa) return;

  // 5) Agrupa mensagens seguidas: se chegar outra depois desta, a outra responde
  await sleep(ESPERA_AGRUPAR_MS);
  const { data: maisNova } = await db
    .from("lead_mensagens")
    .select("id")
    .eq("lead_id", lead.id)
    .eq("direcao", "entrada")
    .eq("autor", "lead")
    .gt("created_at", salva.created_at)
    .limit(1);
  if (maisNova && maisNova.length > 0) return;

  // recarrega: o corretor pode ter assumido durante a espera
  const { data: atual } = await db
    .from("leads")
    .select("*, empreendimento:empreendimentos(nome)")
    .eq("id", lead.id)
    .single();
  if (!atual) return;
  lead = atual as Lead;
  const nomeEmp = (atual as { empreendimento: { nome: string } | null }).empreendimento?.nome ?? null;
  if (!lead.ia_ativa) return;

  // 6) Histórico da conversa e triagem
  const { data: historico } = await db
    .from("lead_mensagens")
    .select("*")
    .eq("lead_id", lead.id)
    .in("autor", ["lead", "ia", "corretor"])
    .order("created_at", { ascending: true })
    .limit(60);

  const resultado = await triarLead(lead, (historico ?? []) as LeadMensagem[], nomeEmp);
  if (!resultado) return;

  // 7) Atualiza os campos do lead (mantém o que já se sabia se a IA mandar null)
  const renda = resultado.renda_familiar ?? lead.renda_familiar;
  const atualizacao: Partial<Lead> = {
    renda_familiar: renda,
    faixa_mcmv: calcularFaixa(renda),
    fgts_saldo: resultado.fgts_saldo ?? lead.fgts_saldo,
    valor_entrada: resultado.valor_entrada ?? lead.valor_entrada,
    possui_restricao_cpf: resultado.possui_restricao_cpf ?? lead.possui_restricao_cpf,
    possui_imovel: resultado.possui_imovel ?? lead.possui_imovel,
    cidade: resultado.cidade ?? lead.cidade,
    triagem_resumo: resultado.resumo ?? lead.triagem_resumo,
    triagem_concluida: lead.triagem_concluida || resultado.triagem_concluida,
    etapa: lead.etapa === "novo_lead" ? "triagem_ia" : lead.etapa,
  };

  const { data: atualizado } = await db.from("leads").update(atualizacao).eq("id", lead.id).select("*").single();

  const mudouTriagem =
    atualizacao.renda_familiar !== lead.renda_familiar ||
    atualizacao.fgts_saldo !== lead.fgts_saldo ||
    atualizacao.possui_restricao_cpf !== lead.possui_restricao_cpf;
  if (mudouTriagem) {
    await db.from("lead_historico").insert({
      lead_id: lead.id,
      tipo: "triagem_atualizada",
      detalhes: {
        renda_familiar: atualizacao.renda_familiar,
        faixa_mcmv: atualizacao.faixa_mcmv,
        fgts_saldo: atualizacao.fgts_saldo,
        valor_entrada: atualizacao.valor_entrada,
        possui_restricao_cpf: atualizacao.possui_restricao_cpf,
      },
    });
  }

  // 8) Responde o cliente
  const envio = await enviarTexto(lead.telefone, resultado.resposta);
  await db.from("lead_mensagens").insert({
    lead_id: lead.id,
    direcao: "saida",
    autor: "ia",
    conteudo: resultado.resposta,
    whatsapp_message_id: envio.messageId,
    metadados: envio.ok ? null : { erro_envio: envio.erro },
  });

  // 9) Avisa o corretor uma única vez quando a triagem termina ou o cliente pede atendimento
  const leadFinal = (atualizado ?? { ...lead, ...atualizacao }) as Lead;
  if (resultado.pediu_corretor) {
    await avisarCorretorTriagem(leadFinal, "pediu_corretor");
  } else if (!lead.triagem_concluida && leadFinal.triagem_concluida) {
    await avisarCorretorTriagem(leadFinal, "concluida");
  }
}
