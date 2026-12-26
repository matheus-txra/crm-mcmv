// Tipos das tabelas do Supabase (espelham supabase/schema.sql)

export type UserRole = "admin" | "corretor";

export type EtapaFunil =
  | "novo_lead"
  | "triagem_ia"
  | "em_atendimento"
  | "simulacao_caixa"
  | "visita_agendada"
  | "aprovado"
  | "perdido";

export type StatusAceite = "sem_corretor" | "pendente" | "aceito";

export type MensagemDirecao = "entrada" | "saida";
export type MensagemAutor = "lead" | "ia" | "corretor" | "sistema";

export type HistoricoTipo =
  | "criacao"
  | "atribuicao"
  | "repasse"
  | "aceite"
  | "mudanca_etapa"
  | "triagem_atualizada"
  | "ia_desativada"
  | "reatribuicao_manual";

export interface Profile {
  id: string;
  nome: string;
  email: string | null;
  telefone_whatsapp: string | null;
  role: UserRole;
  ativo: boolean;
  pausado_roleta: boolean;
  ordem_roleta: number;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Configuracoes {
  id: number;
  ia_ativa_global: boolean;
  tempo_limite_aceite_min: number;
  max_repasses: number;
  ultimo_corretor_id: string | null;
  mensagem_inicial_ia: string;
  updated_at: string;
}

export interface Empreendimento {
  id: string;
  nome: string;
  cidade: string;
  bairro: string | null;
  construtora: string | null;
  valor_min: number | null;
  valor_max: number | null;
  faixas_mcmv: number[];
  meta_form_ids: string[];
  descricao: string | null;
  quartos: string | null;
  destaques: string[];
  fotos: string[];
  mostrar_no_site: boolean;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Lead {
  id: string;
  nome: string;
  telefone: string;
  email: string | null;
  cidade: string | null;

  origem: string;
  meta_leadgen_id: string | null;
  meta_form_id: string | null;
  meta_page_id: string | null;
  meta_ad_id: string | null;
  meta_ad_name: string | null;
  meta_campaign_name: string | null;
  meta_dados_brutos: Record<string, unknown> | null;

  corretor_id: string | null;
  empreendimento_id: string | null;
  etapa: EtapaFunil;
  status_aceite: StatusAceite;
  atribuido_em: string | null;
  prazo_aceite: string | null;
  aceito_em: string | null;
  aceito_no_prazo: boolean | null;
  tentativas_repasse: number;

  ia_ativa: boolean;
  ia_primeira_msg_em: string | null;
  ultima_msg_lead_em: string | null;

  renda_familiar: number | null;
  faixa_mcmv: number | null;
  fgts_saldo: number | null;
  valor_entrada: number | null;
  possui_restricao_cpf: boolean | null;
  possui_imovel: boolean | null;
  triagem_concluida: boolean;
  triagem_resumo: string | null;

  motivo_perda: string | null;
  visita_agendada_em: string | null;
  visita_local: string | null;
  retorno_em: string | null;
  retorno_nota: string | null;
  retorno_avisado_em: string | null;

  created_at: string;
  updated_at: string;
}

export interface LeadMensagem {
  id: string;
  lead_id: string;
  direcao: MensagemDirecao;
  autor: MensagemAutor;
  autor_id: string | null;
  conteudo: string;
  whatsapp_message_id: string | null;
  metadados: Record<string, unknown> | null;
  created_at: string;
}

export interface LeadNota {
  id: string;
  lead_id: string;
  autor_id: string | null;
  conteudo: string;
  created_at: string;
}

export interface LeadHistorico {
  id: string;
  lead_id: string;
  tipo: HistoricoTipo;
  de_corretor_id: string | null;
  para_corretor_id: string | null;
  etapa_anterior: EtapaFunil | null;
  etapa_nova: EtapaFunil | null;
  detalhes: Record<string, unknown> | null;
  created_by: string | null;
  created_at: string;
}

export interface RankingCorretor {
  corretor_id: string;
  nome: string;
  pausado_roleta: boolean;
  total_leads: number;
  aceitos: number;
  aceitos_no_prazo: number;
  em_atendimento: number;
  visitas: number;
  aprovados: number;
  perdidos: number;
  taxa_aceite_prazo: number | null;
  taxa_conversao: number | null;
}

export interface MetricasGerais {
  total_leads: number;
  leads_hoje: number;
  pendentes_aceite: number;
  sem_corretor: number;
  em_triagem_ia: number;
  triagem_concluida: number;
  aprovados: number;
  perdidos: number;
  taxa_aceite_prazo: number | null;
  tempo_medio_aceite_min: number | null;
}
