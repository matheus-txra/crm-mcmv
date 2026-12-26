import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock, History, Megaphone, MessageSquare, StickyNote, Wallet } from "lucide-react";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { cn, formatarDataHora, formatarTelefone, labelEtapa, minutosRestantes } from "@/lib/utils";
import { PainelAgendaLead } from "@/components/lead/agenda";
import { AcoesLead, AtualizarAoVivo, Conversa, FormDadosLead, Notas } from "@/components/lead/lead-components";
import type { Empreendimento, Lead, LeadHistorico, LeadMensagem, LeadNota, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Lead" };
export const dynamic = "force-dynamic";

const TEXTO_HISTORICO: Record<string, string> = {
  criacao: "Lead criado",
  atribuicao: "Distribuído pela roleta",
  repasse: "Repassado (prazo estourado)",
  aceite: "Atendimento assumido",
  mudanca_etapa: "Mudou de etapa",
  triagem_atualizada: "Triagem atualizada pela IA",
  ia_desativada: "IA alterada",
  reatribuicao_manual: "Reatribuído pelo gestor",
};

export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ retorno?: string }>;
}) {
  const { id } = await params;
  const { retorno: abrirRetorno } = await searchParams;
  const { supabase, profile, isAdmin } = await getUsuarioAtual();

  const { data: leadData } = await supabase
    .from("leads")
    .select("*, empreendimento:empreendimentos(nome)")
    .eq("id", id)
    .maybeSingle();
  if (!leadData) notFound();
  const lead = leadData as Lead & { empreendimento: { nome: string } | null };

  const [{ data: mensagens }, { data: notas }, { data: historico }, { data: empreendimentos }, { data: equipe }, { data: cfg }] =
    await Promise.all([
      supabase.from("lead_mensagens").select("*").eq("lead_id", id).order("created_at", { ascending: true }).limit(300),
      supabase.from("lead_notas").select("*").eq("lead_id", id).order("created_at", { ascending: false }),
      supabase.from("lead_historico").select("*").eq("lead_id", id).order("created_at", { ascending: false }).limit(50),
      supabase.from("empreendimentos").select("id, nome, ativo").order("nome"),
      supabase.from("profiles").select("id, nome, role, ativo"),
      supabase.from("configuracoes").select("ia_ativa_global").eq("id", 1).single(),
    ]);
  const iaDisponivel = Boolean(cfg?.ia_ativa_global && process.env.WHATSAPP_API_URL && process.env.ANTHROPIC_API_KEY);

  const nomes = new Map((equipe ?? []).map((p) => [p.id as string, p.nome as string]));
  const corretores = ((equipe ?? []) as Pick<Profile, "id" | "nome" | "role" | "ativo">[]).filter(
    (p) => p.role === "corretor" && p.ativo
  );
  const respostasMeta = (lead.meta_dados_brutos as { respostas?: Record<string, string> } | null)?.respostas ?? null;
  const restante = lead.status_aceite === "pendente" ? minutosRestantes(lead.prazo_aceite) : null;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-8">
      <AtualizarAoVivo leadId={lead.id} />

      <Link href="/funil" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Voltar ao funil
      </Link>

      {/* Cabeçalho */}
      <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-slate-900">{lead.nome}</h1>
            <p className="text-sm text-slate-500">
              {formatarTelefone(lead.telefone)}
              {lead.email ? ` · ${lead.email}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700">{labelEtapa(lead.etapa)}</span>
              {lead.faixa_mcmv && <span className="rounded-full bg-accent-50 px-2 py-0.5 font-semibold text-accent-700">Faixa {lead.faixa_mcmv}</span>}
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                Corretor: {lead.corretor_id ? nomes.get(lead.corretor_id) ?? "—" : "nenhum"}
              </span>
              <span className={cn("rounded-full px-2 py-0.5 font-medium", lead.ia_ativa ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-500")}>
                IA {lead.ia_ativa ? "ativa" : "desligada"}
              </span>
              {lead.status_aceite === "pendente" && restante !== null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-500 px-2 py-0.5 font-semibold text-white">
                  <Clock className="h-3 w-3" />
                  {restante > 0 ? `Assuma em ${restante} min` : "Prazo estourado"}
                </span>
              )}
            </div>
          </div>
        </div>

        <AcoesLead
          lead={lead}
          podeAssumir={lead.status_aceite === "pendente" && (isAdmin || lead.corretor_id === profile.id)}
          isAdmin={isAdmin}
          corretores={corretores.map((c) => ({ id: c.id, nome: c.nome }))}
          iaDisponivel={iaDisponivel}
        />

        <PainelAgendaLead
          leadId={lead.id}
          nome={lead.nome}
          visita={lead.visita_agendada_em}
          local={lead.visita_local}
          emVisita={lead.etapa === "visita_agendada"}
          retorno={lead.retorno_em}
          nota={lead.retorno_nota}
          abrirRetornoAoCarregar={abrirRetorno === "1"}
        />

        {lead.etapa === "perdido" && lead.motivo_perda && (
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
            <strong>Motivo da perda:</strong> {lead.motivo_perda}
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {/* Conversa */}
          <Bloco icone={<MessageSquare className="h-4 w-4" />} titulo="Conversa no WhatsApp (IA)">
            <Conversa mensagens={(mensagens ?? []) as LeadMensagem[]} />
          </Bloco>

          {/* Notas */}
          <Bloco icone={<StickyNote className="h-4 w-4" />} titulo="Notas internas">
            <Notas
              leadId={lead.id}
              notas={((notas ?? []) as LeadNota[]).map((n) => ({ ...n, autor_nome: n.autor_id ? nomes.get(n.autor_id) ?? "—" : "—" }))}
              usuarioId={profile.id}
              isAdmin={isAdmin}
            />
          </Bloco>
        </div>

        <div className="space-y-4 lg:col-span-2">
          {/* Dados MCMV */}
          <Bloco icone={<Wallet className="h-4 w-4" />} titulo="Dados MCMV">
            {lead.triagem_resumo && (
              <p className="mb-3 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
                <strong>Resumo da IA:</strong> {lead.triagem_resumo}
              </p>
            )}
            <FormDadosLead
              lead={lead}
              empreendimentos={((empreendimentos ?? []) as Pick<Empreendimento, "id" | "nome" | "ativo">[]).filter(
                (e) => e.ativo || e.id === lead.empreendimento_id
              )}
            />
          </Bloco>

          {/* Origem */}
          <Bloco icone={<Megaphone className="h-4 w-4" />} titulo="Origem">
            <dl className="space-y-1.5 text-sm">
              <Linha rotulo="Origem" valor={lead.origem === "meta_ads" ? "Meta Ads" : lead.origem === "meta_teste" ? "Teste da Meta" : lead.origem === "whatsapp" ? "WhatsApp" : lead.origem} />
              <Linha rotulo="Campanha" valor={lead.meta_campaign_name} />
              <Linha rotulo="Anúncio" valor={lead.meta_ad_name} />
              <Linha rotulo="Empreendimento" valor={lead.empreendimento?.nome} />
              <Linha rotulo="Entrou em" valor={formatarDataHora(lead.created_at)} />
            </dl>
            {respostasMeta && Object.keys(respostasMeta).length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-medium text-slate-700">Respostas do formulário</summary>
                <dl className="mt-2 space-y-1">
                  {Object.entries(respostasMeta).map(([k, v]) => (
                    <Linha key={k} rotulo={k.replace(/_/g, " ")} valor={v} />
                  ))}
                </dl>
              </details>
            )}
          </Bloco>

          {/* Histórico */}
          <Bloco icone={<History className="h-4 w-4" />} titulo="Histórico">
            <ol className="space-y-3">
              {((historico ?? []) as LeadHistorico[]).map((h) => (
                <li key={h.id} className="relative border-l-2 border-slate-200 pl-3 text-sm">
                  <p className="font-medium text-slate-800">{TEXTO_HISTORICO[h.tipo] ?? h.tipo}</p>
                  <p className="text-xs text-slate-500">
                    {h.tipo === "mudanca_etapa" && h.etapa_anterior && h.etapa_nova
                      ? `${labelEtapa(h.etapa_anterior)} → ${labelEtapa(h.etapa_nova)} · `
                      : ""}
                    {h.para_corretor_id ? `para ${nomes.get(h.para_corretor_id) ?? "—"} · ` : ""}
                    {h.tipo === "ia_desativada" && h.detalhes ? `${(h.detalhes as { ia_ativa?: boolean }).ia_ativa ? "IA religada" : "IA desligada"} · ` : ""}
                    {h.created_by ? `por ${nomes.get(h.created_by) ?? "—"} · ` : ""}
                    {formatarDataHora(h.created_at)}
                  </p>
                </li>
              ))}
              {(historico ?? []).length === 0 && <p className="text-sm text-slate-500">Sem eventos.</p>}
            </ol>
          </Bloco>
        </div>
      </div>
    </div>
  );
}

function Bloco({ icone, titulo, children }: { icone: React.ReactNode; titulo: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <span className="text-brand-600">{icone}</span>
        <h2 className="text-sm font-semibold text-slate-900">{titulo}</h2>
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="capitalize text-slate-500">{rotulo}</dt>
      <dd className="text-right text-slate-800">{valor || "—"}</dd>
    </div>
  );
}
