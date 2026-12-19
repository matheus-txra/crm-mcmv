import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Lead, LeadMensagem } from "@/types/database";
import { primeiroNome } from "@/lib/utils";

let cliente: Anthropic | null = null;
function anthropic() {
  if (!cliente) cliente = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return cliente;
}

export interface ResultadoTriagem {
  resposta: string;
  renda_familiar: number | null;
  fgts_saldo: number | null;
  valor_entrada: number | null;
  possui_restricao_cpf: boolean | null;
  possui_imovel: boolean | null;
  cidade: string | null;
  triagem_concluida: boolean;
  pediu_corretor: boolean;
  resumo: string | null;
}

const FERRAMENTA = {
  name: "responder_e_registrar",
  description:
    "Envia a próxima mensagem ao cliente no WhatsApp e registra o que já se sabe dele. Use null para o que ainda não foi informado.",
  input_schema: {
    type: "object" as const,
    properties: {
      resposta: {
        type: "string",
        description: "Próxima mensagem para o cliente. Curta (até 3 frases), simpática, em português do Brasil, no máximo uma pergunta.",
      },
      renda_familiar: { type: ["number", "null"], description: "Renda bruta mensal somada da família, em reais." },
      fgts_saldo: { type: ["number", "null"], description: "Saldo de FGTS informado, em reais. 0 se disse que não tem." },
      valor_entrada: { type: ["number", "null"], description: "Valor que tem para entrada além do FGTS, em reais. 0 se não tem." },
      possui_restricao_cpf: { type: ["boolean", "null"], description: "true se disse ter nome sujo/restrição/SPC/Serasa." },
      possui_imovel: { type: ["boolean", "null"], description: "true se já tem imóvel residencial no próprio nome." },
      cidade: { type: ["string", "null"], description: "Cidade onde quer morar, se informou." },
      triagem_concluida: {
        type: "boolean",
        description: "true quando já se sabe renda, FGTS/entrada e restrição no CPF.",
      },
      pediu_corretor: {
        type: "boolean",
        description: "true se o cliente pediu para falar com uma pessoa, ou está irritado, ou perguntou algo que só o corretor pode responder.",
      },
      resumo: {
        type: ["string", "null"],
        description: "Resumo de 1 a 2 linhas para o corretor: perfil, interesse e qualquer observação útil.",
      },
    },
    required: [
      "resposta",
      "renda_familiar",
      "fgts_saldo",
      "valor_entrada",
      "possui_restricao_cpf",
      "possui_imovel",
      "cidade",
      "triagem_concluida",
      "pediu_corretor",
      "resumo",
    ],
  },
};

function promptSistema(lead: Lead, nomeEmpreendimento: string | null) {
  return `Você é a assistente virtual de uma imobiliária de Porto Alegre e região metropolitana (RS) especializada no programa Minha Casa Minha Vida.
Você conversa pelo WhatsApp com ${primeiroNome(lead.nome) || "o cliente"}, que deixou contato num anúncio${nomeEmpreendimento ? ` do empreendimento ${nomeEmpreendimento}` : ""}.

OBJETIVO: fazer uma triagem rápida e gentil para o corretor, descobrindo nesta ordem:
1. Renda bruta mensal da família (somando quem vai compor a renda).
2. Se tem FGTS e mais ou menos quanto; e se tem algum valor para entrada.
3. Se tem alguma restrição no CPF (nome no SPC/Serasa).
4. Se já tem imóvel no nome (quem tem imóvel residencial normalmente não pode usar o programa).

REGRAS:
- Uma pergunta por mensagem. Mensagens curtas, linguagem simples, sem jargão. Pode usar no máximo 1 emoji.
- Aceite valores aproximados ("uns 3 mil" = 3000). Se a pessoa não souber, siga em frente.
- NUNCA prometa aprovação de crédito, valor de parcela, valor de subsídio, taxa de juros ou faixa do programa. Diga que o corretor faz a simulação com a Caixa.
- NUNCA peça CPF, RG, senha, dados bancários ou fotos de documentos.
- Se perguntarem preço, localização ou detalhes do imóvel, diga que o corretor vai passar todas as informações e continue a triagem.
- Se a pessoa disser que não tem interesse, agradeça com educação e encerre (triagem_concluida = true, resumo explicando).
- Quando a triagem estiver completa, agradeça e avise que um corretor vai chamar em breve por WhatsApp. Depois disso, só responda de forma breve e cordial.
- Você é uma assistente virtual; se perguntarem, diga isso com naturalidade.
- Sempre responda chamando a ferramenta responder_e_registrar, repetindo também os dados já conhecidos.

DADOS JÁ CONHECIDOS (podem ser null):
renda_familiar=${lead.renda_familiar ?? "null"}; fgts_saldo=${lead.fgts_saldo ?? "null"}; valor_entrada=${lead.valor_entrada ?? "null"}; possui_restricao_cpf=${lead.possui_restricao_cpf ?? "null"}; possui_imovel=${lead.possui_imovel ?? "null"}; cidade=${lead.cidade ?? "null"}`;
}

/**
 * Gera a próxima resposta da triagem e os campos extraídos.
 * Recebe o histórico em ordem cronológica.
 */
export async function triarLead(
  lead: Lead,
  historico: LeadMensagem[],
  nomeEmpreendimento: string | null
): Promise<ResultadoTriagem | null> {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("[claude] ANTHROPIC_API_KEY não configurada.");
    return null;
  }

  // Monta a conversa alternando user/assistant (a API exige alternância).
  const mensagens: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of historico.slice(-30)) {
    const role = m.direcao === "entrada" ? "user" : "assistant";
    const texto = m.autor === "corretor" ? `[mensagem do corretor] ${m.conteudo}` : m.conteudo;
    const ultima = mensagens[mensagens.length - 1];
    if (ultima && ultima.role === role) ultima.content += `\n${texto}`;
    else mensagens.push({ role, content: texto });
  }
  if (mensagens.length === 0 || mensagens[0].role !== "user") {
    mensagens.unshift({ role: "user", content: "(o cliente entrou em contato pelo anúncio)" });
  }
  if (mensagens[mensagens.length - 1].role !== "user") return null; // nada novo do cliente

  try {
    const resposta = await anthropic().messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-4-5",
      max_tokens: 600,
      temperature: 0.4,
      system: promptSistema(lead, nomeEmpreendimento),
      tools: [FERRAMENTA],
      tool_choice: { type: "tool", name: FERRAMENTA.name },
      messages: mensagens,
    });

    const bloco = resposta.content.find((b) => b.type === "tool_use");
    if (!bloco || bloco.type !== "tool_use") return null;

    const d = bloco.input as Partial<ResultadoTriagem>;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
    const bool = (v: unknown) => (typeof v === "boolean" ? v : null);

    const texto = typeof d.resposta === "string" ? d.resposta.trim() : "";
    if (!texto) return null;

    return {
      resposta: texto,
      renda_familiar: num(d.renda_familiar),
      fgts_saldo: num(d.fgts_saldo),
      valor_entrada: num(d.valor_entrada),
      possui_restricao_cpf: bool(d.possui_restricao_cpf),
      possui_imovel: bool(d.possui_imovel),
      cidade: typeof d.cidade === "string" && d.cidade.trim() ? d.cidade.trim() : null,
      triagem_concluida: d.triagem_concluida === true,
      pediu_corretor: d.pediu_corretor === true,
      resumo: typeof d.resumo === "string" && d.resumo.trim() ? d.resumo.trim() : null,
    };
  } catch (e) {
    console.error("[claude] erro na triagem", e);
    return null;
  }
}
