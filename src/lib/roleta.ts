import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { enviarTexto } from "@/lib/whatsapp";
import { enviarPush, idsGestores } from "@/lib/push";
import {
  appUrl,
  aleatorioEntre,
  formatarMoeda,
  formatarTelefone,
  linkWhatsApp,
  primeiroNome,
  sleep,
} from "@/lib/utils";
import type { Configuracoes, Lead, Profile } from "@/types/database";

export async function getConfiguracoes(): Promise<Configuracoes> {
  const db = createAdminClient();
  const { data, error } = await db.from("configuracoes").select("*").eq("id", 1).single();
  if (error || !data) throw new Error(`Configurações não encontradas: ${error?.message}`);
  return data as Configuracoes;
}

async function registrarMensagemSistema(leadId: string, conteudo: string) {
  const db = createAdminClient();
  await db.from("lead_mensagens").insert({ lead_id: leadId, direcao: "saida", autor: "sistema", conteudo });
}

function resumoLead(lead: Lead, empreendimento?: string | null) {
  const linhas = [
    `👤 *${lead.nome}*`,
    `📱 ${formatarTelefone(lead.telefone)}`,
    lead.cidade ? `📍 ${lead.cidade}` : null,
    empreendimento ? `🏢 ${empreendimento}` : null,
    lead.meta_campaign_name ? `📣 ${lead.meta_campaign_name}` : null,
    lead.renda_familiar ? `💰 Renda: ${formatarMoeda(lead.renda_familiar)}` : null,
  ];
  return linhas.filter(Boolean).join("\n");
}

/**
 * Distribui o lead pela roleta e avisa o corretor e o gestor no WhatsApp.
 * tipo = 'atribuicao' para lead novo, 'repasse' quando estourou o prazo.
 */
export async function distribuirLead(
  leadId: string,
  tipo: "atribuicao" | "repasse" = "atribuicao",
  excluirCorretorId: string | null = null,
  avisarSemCorretor = true
): Promise<Profile | null> {
  const db = createAdminClient();

  const { data: corretorId, error } = await db.rpc("atribuir_lead_roleta", {
    p_lead_id: leadId,
    p_excluir_corretor: excluirCorretorId,
    p_tipo: tipo,
  });
  if (error) throw new Error(`Roleta: ${error.message}`);

  const { data: leadData } = await db
    .from("leads")
    .select("*, empreendimento:empreendimentos(nome)")
    .eq("id", leadId)
    .single();
  if (!leadData) return null;
  const lead = leadData as Lead & { empreendimento: { nome: string } | null };
  const nomeEmp = lead.empreendimento?.nome ?? null;

  const config = await getConfiguracoes();
  const admin = process.env.ADMIN_WHATSAPP;
  const linkCrm = appUrl(`/leads/${lead.id}`);

  // Nenhum corretor disponível: só o gestor é avisado
  if (!corretorId) {
    if (!avisarSemCorretor) return null;
    if (tipo === "atribuicao") {
      await enviarPush(await idsGestores(), {
        titulo: "⚠️ Lead sem corretor disponível",
        corpo: `${lead.nome}: todos os corretores estão pausados.`,
        url: linkCrm,
        tag: `lead-${lead.id}`,
        insistente: true,
      });
    }
    if (admin && tipo === "atribuicao") {
      await enviarTexto(
        admin,
        `⚠️ *Lead sem corretor disponível*\nTodos os corretores estão pausados ou inativos.\n\n${resumoLead(lead, nomeEmp)}\n\n🔗 ${linkCrm}`
      );
    }
    await registrarMensagemSistema(leadId, "Nenhum corretor disponível na roleta. Gestor avisado.");
    return null;
  }

  const { data: corretorData } = await db.from("profiles").select("*").eq("id", corretorId).single();
  const corretor = corretorData as Profile | null;
  if (!corretor) return null;

  const titulo = tipo === "repasse" ? "🔁 *Lead repassado para você*" : "🏠 *Novo lead MCMV para você*";
  const msgCorretor = [
    titulo,
    "",
    resumoLead(lead, nomeEmp),
    "",
    `⏱️ Você tem *${config.tempo_limite_aceite_min} min* para assumir no CRM, senão ele vai para o próximo corretor.`,
    `✅ Assumir: ${linkCrm}`,
    `💬 Chamar: ${linkWhatsApp(lead.telefone, `Olá, ${primeiroNome(lead.nome)}! Aqui é ${primeiroNome(corretor.nome)}, da imobiliária. Tudo bem?`)}`,
  ].join("\n");

  await enviarPush([corretor.id], {
    titulo: tipo === "repasse" ? "🔁 Lead repassado para você" : "🏠 Lead novo para você",
    corpo: `${lead.nome}${lead.cidade ? ` · ${lead.cidade}` : ""}${nomeEmp ? ` · ${nomeEmp}` : ""}. Assuma em até ${config.tempo_limite_aceite_min} min.`,
    url: linkCrm,
    tag: `lead-${lead.id}`,
    insistente: true,
  });

  if (corretor.telefone_whatsapp) {
    await enviarTexto(corretor.telefone_whatsapp, msgCorretor);
  }

  const gestores = (await idsGestores()).filter((id) => id !== corretor.id);
  if (gestores.length) {
    await enviarPush(gestores, {
      titulo: tipo === "repasse" ? `🔁 Repasse → ${corretor.nome}` : `📥 Lead novo → ${corretor.nome}`,
      corpo: `${lead.nome}${nomeEmp ? ` · ${nomeEmp}` : ""}`,
      url: linkCrm,
      tag: `gestor-lead-${lead.id}`,
    });
  }

  if (admin && admin !== corretor.telefone_whatsapp) {
    const msgAdmin = [
      tipo === "repasse" ? `🔁 Lead repassado para *${corretor.nome}*` : `📥 Novo lead → *${corretor.nome}*`,
      "",
      resumoLead(lead, nomeEmp),
      "",
      `💬 ${linkWhatsApp(lead.telefone)}`,
      `🔗 ${linkCrm}`,
    ].join("\n");
    await enviarTexto(admin, msgAdmin);
  }

  await registrarMensagemSistema(
    leadId,
    tipo === "repasse" ? `Lead repassado para ${corretor.nome} (prazo de aceite estourado).` : `Lead distribuído para ${corretor.nome}.`
  );

  return corretor;
}

/**
 * Primeira mensagem da IA para o lead, com atraso humanizado.
 * Deve rodar dentro de after() para não segurar a resposta do webhook.
 */
export async function enviarPrimeiraMensagemIA(leadId: string) {
  const min = Number(process.env.IA_DELAY_MIN_SEGUNDOS || 15);
  const max = Number(process.env.IA_DELAY_MAX_SEGUNDOS || 30);
  await sleep(aleatorioEntre(min, Math.max(min, max)) * 1000);

  const db = createAdminClient();
  const config = await getConfiguracoes();
  if (!config.ia_ativa_global) return;

  const { data } = await db.from("leads").select("*").eq("id", leadId).single();
  const lead = data as Lead | null;
  // corretor pode ter assumido durante a espera
  if (!lead || !lead.ia_ativa || lead.ia_primeira_msg_em) return;

  const texto = config.mensagem_inicial_ia.replaceAll("{nome}", primeiroNome(lead.nome) || "tudo bem");
  const envio = await enviarTexto(lead.telefone, texto);
  if (!envio.ok) {
    await registrarMensagemSistema(leadId, `Falha ao enviar a primeira mensagem da IA: ${envio.erro ?? "erro desconhecido"}`);
    return;
  }

  await db.from("lead_mensagens").insert({
    lead_id: leadId,
    direcao: "saida",
    autor: "ia",
    conteudo: texto,
    whatsapp_message_id: envio.messageId,
  });

  await db
    .from("leads")
    .update({
      ia_primeira_msg_em: new Date().toISOString(),
      etapa: lead.etapa === "novo_lead" ? "triagem_ia" : lead.etapa,
    })
    .eq("id", leadId);
}

/** Avisa o corretor dono do lead quando a triagem termina ou o cliente pede atendimento humano. */
export async function avisarCorretorTriagem(lead: Lead, motivo: "concluida" | "pediu_corretor") {
  if (!lead.corretor_id) return;

  await enviarPush([lead.corretor_id], {
    titulo: motivo === "concluida" ? "✅ Triagem concluída" : "🙋 Cliente quer falar com corretor",
    corpo: `${lead.nome}${lead.renda_familiar ? ` · renda ${formatarMoeda(lead.renda_familiar)}` : ""}${lead.faixa_mcmv ? ` · faixa ${lead.faixa_mcmv}` : ""}`,
    url: appUrl(`/leads/${lead.id}`),
    tag: `triagem-${lead.id}`,
    insistente: motivo === "pediu_corretor",
  });

  const db = createAdminClient();
  const { data } = await db.from("profiles").select("*").eq("id", lead.corretor_id).single();
  const corretor = data as Profile | null;
  if (!corretor?.telefone_whatsapp) return;

  const titulo =
    motivo === "concluida" ? "✅ *Triagem concluída pela IA*" : "🙋 *Cliente pediu para falar com um corretor*";

  const linhas = [
    titulo,
    "",
    `👤 *${lead.nome}* — ${formatarTelefone(lead.telefone)}`,
    `💰 Renda: ${formatarMoeda(lead.renda_familiar)}${lead.faixa_mcmv ? ` (provável faixa ${lead.faixa_mcmv})` : ""}`,
    `🏦 FGTS: ${formatarMoeda(lead.fgts_saldo)} · Entrada: ${formatarMoeda(lead.valor_entrada)}`,
    `📋 Restrição no CPF: ${lead.possui_restricao_cpf === null ? "não informou" : lead.possui_restricao_cpf ? "SIM" : "não"}`,
    lead.possui_imovel ? "⚠️ Disse que já tem imóvel no nome" : null,
    lead.triagem_resumo ? `📝 ${lead.triagem_resumo}` : null,
    "",
    `🔗 ${appUrl(`/leads/${lead.id}`)}`,
    `💬 ${linkWhatsApp(lead.telefone)}`,
  ];

  await enviarTexto(corretor.telefone_whatsapp, linhas.filter((l) => l !== null).join("\n"));
}
