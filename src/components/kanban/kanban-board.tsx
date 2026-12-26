"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  AlertTriangle,
  Bot,
  CalendarCheck,
  Building2,
  CheckCircle2,
  Hand,
  Loader2,
  MapPin,
  MessageCircle,
  Search,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { assumirLead, moverEtapa } from "@/app/actions/leads";
import { ModalRetorno, ModalVisita } from "@/components/lead/agenda";
import {
  ETAPAS,
  SALA_PROSPERA,
  cn,
  formatarDiaHora,
  formatarMoeda,
  linkWhatsApp,
  minutosRestantes,
  primeiroNome,
  tempoRelativo,
} from "@/lib/utils";
import type { EtapaFunil, Lead, Profile } from "@/types/database";

export type LeadCard = Pick<
  Lead,
  | "id"
  | "nome"
  | "telefone"
  | "cidade"
  | "etapa"
  | "status_aceite"
  | "prazo_aceite"
  | "corretor_id"
  | "faixa_mcmv"
  | "renda_familiar"
  | "fgts_saldo"
  | "possui_restricao_cpf"
  | "ia_ativa"
  | "triagem_concluida"
  | "created_at"
  | "updated_at"
  | "origem"
  | "visita_agendada_em"
  | "visita_local"
  | "retorno_em"
  | "retorno_nota"
> & { empreendimento_nome: string | null };

interface Props {
  leadsIniciais: LeadCard[];
  corretores: Pick<Profile, "id" | "nome">[];
  usuarioId: string;
  isAdmin: boolean;
  filtroCorretor: string;
}

export function KanbanBoard({ leadsIniciais, corretores, usuarioId, isAdmin, filtroCorretor }: Props) {
  const router = useRouter();
  const [leads, setLeads] = useState<LeadCard[]>(leadsIniciais);
  const [busca, setBusca] = useState("");
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<EtapaFunil | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, iniciar] = useTransition();
  const [modal, setModal] = useState<{ tipo: "visita" | "retorno"; lead: LeadCard } | null>(null);

  // dados novos do servidor (refresh / realtime)
  useEffect(() => setLeads(leadsIniciais), [leadsIniciais]);

  // relógio para os prazos de aceite
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  // tempo real: qualquer mudança em leads recarrega o quadro (com pequeno atraso para agrupar)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const supabase = createClient();
    const canal = supabase
      .channel("funil-leads")
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => router.refresh(), 800);
      })
      .subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(canal);
    };
  }, [router]);

  const nomeCorretor = useMemo(() => new Map(corretores.map((c) => [c.id, c.nome])), [corretores]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qDigitos = q.replace(/\D/g, "");
    if (!q) return leads;
    return leads.filter(
      (l) =>
        l.nome.toLowerCase().includes(q) ||
        (qDigitos.length >= 3 && l.telefone.includes(qDigitos)) ||
        (l.cidade ?? "").toLowerCase().includes(q) ||
        (l.empreendimento_nome ?? "").toLowerCase().includes(q)
    );
  }, [leads, busca]);

  const porColuna = useMemo(() => {
    const mapa = new Map<EtapaFunil, LeadCard[]>();
    ETAPAS.forEach((e) => mapa.set(e.id, []));
    for (const l of filtrados) mapa.get(l.etapa)?.push(l);
    // pendentes de aceite primeiro
    mapa.forEach((lista) =>
      lista.sort((a, b) => {
        const pa = a.status_aceite === "pendente" ? 0 : 1;
        const pb = b.status_aceite === "pendente" ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      })
    );
    return mapa;
  }, [filtrados]);

  function mover(leadId: string, etapa: EtapaFunil) {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead || lead.etapa === etapa) return;

    let motivo: string | undefined;
    if (etapa === "perdido") {
      const r = window.prompt(`Por que o lead ${primeiroNome(lead.nome)} foi perdido?`);
      if (!r?.trim()) return;
      motivo = r.trim();
    }
    if (etapa === "visita_agendada") {
      setModal({ tipo: "visita", lead });
      return;
    }

    const anterior = lead.etapa;
    setErro(null);
    setLeads((ls) => ls.map((l) => (l.id === leadId ? { ...l, etapa } : l)));
    iniciar(async () => {
      const res = await moverEtapa(leadId, etapa, motivo);
      if (!res.ok) {
        setLeads((ls) => ls.map((l) => (l.id === leadId ? { ...l, etapa: anterior } : l)));
        setErro(res.erro ?? "Não foi possível mover o lead.");
      }
    });
  }

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col lg:h-dvh">
      {/* Barra de filtros */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-3 lg:px-6">
        <h1 className="mr-2 text-lg font-semibold text-slate-900">Funil</h1>

        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar nome, telefone, cidade"
            className="h-9 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
        </div>

        {isAdmin && (
          <select
            value={filtroCorretor}
            onChange={(e) => router.push(e.target.value ? `/funil?corretor=${e.target.value}` : "/funil")}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm outline-none focus:border-brand-500"
          >
            <option value="">Todos os corretores</option>
            {corretores.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        )}

        <span className="ml-auto text-xs text-slate-500">{filtrados.length} leads</span>
      </div>

      {erro && (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 lg:mx-6">
          <AlertTriangle className="h-4 w-4" /> {erro}
        </div>
      )}

      {/* Colunas */}
      <div className="scroll-fino flex flex-1 snap-x snap-mandatory gap-3 overflow-x-auto p-4 lg:snap-none lg:px-6">
        {ETAPAS.map((etapa) => {
          const lista = porColuna.get(etapa.id) ?? [];
          const pendentes = lista.filter((l) => l.status_aceite === "pendente").length;
          return (
            <section
              key={etapa.id}
              onDragOver={(e) => {
                e.preventDefault();
                setColunaAlvo(etapa.id);
              }}
              onDragLeave={() => setColunaAlvo((c) => (c === etapa.id ? null : c))}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/plain");
                setColunaAlvo(null);
                setArrastando(null);
                if (id) mover(id, etapa.id);
              }}
              className={cn(
                "flex w-[85vw] shrink-0 snap-start flex-col rounded-xl bg-slate-100 sm:w-72",
                colunaAlvo === etapa.id && "ring-2 ring-accent-400"
              )}
            >
              <header className="flex items-center gap-2 px-3 py-2.5">
                <span className={cn("h-2.5 w-2.5 rounded-full", etapa.cor)} />
                <h2 className="text-sm font-semibold text-slate-800">{etapa.label}</h2>
                <span className="rounded-full bg-white px-2 text-xs font-medium text-slate-600">{lista.length}</span>
                {pendentes > 0 && (
                  <span className="ml-auto rounded-full bg-accent-500 px-2 text-xs font-semibold text-white">
                    {pendentes} aguardando
                  </span>
                )}
              </header>

              <div className="scroll-fino flex-1 space-y-2 overflow-y-auto px-2 pb-3">
                {lista.length === 0 && (
                  <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">
                    Nenhum lead
                  </p>
                )}
                {lista.map((l) => (
                  <CardLead
                    key={l.id}
                    lead={l}
                    podeAssumir={l.status_aceite === "pendente" && (isAdmin || l.corretor_id === usuarioId)}
                    nomeCorretor={isAdmin ? nomeCorretor.get(l.corretor_id ?? "") ?? null : null}
                    arrastando={arrastando === l.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", l.id);
                      e.dataTransfer.effectAllowed = "move";
                      setArrastando(l.id);
                    }}
                    onDragEnd={() => {
                      setArrastando(null);
                      setColunaAlvo(null);
                    }}
                    onMover={(etapaNova) => mover(l.id, etapaNova)}
                    onRetorno={() => setModal({ tipo: "retorno", lead: l })}
                    onAssumido={() =>
                      setLeads((ls) =>
                        ls.map((x) =>
                          x.id === l.id
                            ? {
                                ...x,
                                status_aceite: "aceito",
                                ia_ativa: false,
                                etapa: x.etapa === "novo_lead" || x.etapa === "triagem_ia" ? "em_atendimento" : x.etapa,
                              }
                            : x
                        )
                      )
                    }
                    onErro={setErro}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {modal?.tipo === "visita" && (
        <ModalVisita
          leadId={modal.lead.id}
          nome={modal.lead.nome}
          visitaAtual={modal.lead.visita_agendada_em}
          localAtual={modal.lead.visita_local}
          onFechar={() => setModal(null)}
          onSalvo={({ visita, local }) =>
            setLeads((ls) =>
              ls.map((x) =>
                x.id === modal.lead.id ? { ...x, etapa: "visita_agendada", visita_agendada_em: visita, visita_local: local } : x
              )
            )
          }
        />
      )}
      {modal?.tipo === "retorno" && (
        <ModalRetorno
          leadId={modal.lead.id}
          nome={modal.lead.nome}
          retornoAtual={modal.lead.retorno_em}
          notaAtual={modal.lead.retorno_nota}
          onFechar={() => setModal(null)}
          onSalvo={({ retorno, nota }) =>
            setLeads((ls) => ls.map((x) => (x.id === modal.lead.id ? { ...x, retorno_em: retorno, retorno_nota: nota || null } : x)))
          }
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------

function CardLead({
  lead,
  podeAssumir,
  nomeCorretor,
  arrastando,
  onDragStart,
  onDragEnd,
  onMover,
  onRetorno,
  onAssumido,
  onErro,
}: {
  lead: LeadCard;
  podeAssumir: boolean;
  nomeCorretor: string | null;
  arrastando: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onMover: (etapa: EtapaFunil) => void;
  onRetorno: () => void;
  onAssumido: () => void;
  onErro: (msg: string) => void;
}) {
  const [assumindo, iniciar] = useTransition();
  const pendente = lead.status_aceite === "pendente";
  const restante = pendente ? minutosRestantes(lead.prazo_aceite) : null;
  const estourado = restante !== null && restante <= 0;

  function assumir() {
    iniciar(async () => {
      const r = await assumirLead(lead.id);
      if (r.ok) onAssumido();
      else onErro(r.erro ?? "Não foi possível assumir o lead.");
    });
  }

  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        "cursor-grab rounded-lg bg-white p-3 shadow-sm ring-1 transition active:cursor-grabbing",
        pendente ? "alerta-pendente ring-accent-400" : "ring-slate-200",
        lead.status_aceite === "sem_corretor" && "ring-red-400",
        arrastando && "opacity-50"
      )}
    >
      {pendente && (
        <div
          className={cn(
            "-mx-3 -mt-3 mb-2 flex items-center gap-1.5 rounded-t-lg px-3 py-1 text-xs font-semibold",
            estourado ? "bg-red-500 text-white" : "bg-accent-500 text-white"
          )}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          {estourado ? "Prazo estourado: vai ser repassado" : `Assuma em ${restante} min`}
        </div>
      )}
      {lead.status_aceite === "sem_corretor" && (
        <div className="-mx-3 -mt-3 mb-2 rounded-t-lg bg-red-500 px-3 py-1 text-xs font-semibold text-white">
          Sem corretor
        </div>
      )}

      <Link href={`/leads/${lead.id}`} className="block">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-sm font-semibold text-slate-900 hover:text-brand-600">{lead.nome}</h3>
          {lead.faixa_mcmv && (
            <span className="shrink-0 rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700">
              Faixa {lead.faixa_mcmv}
            </span>
          )}
        </div>

        {lead.etapa === "visita_agendada" && lead.visita_agendada_em && (
          <p className="mt-1.5 flex items-start gap-1.5 rounded-md bg-sky-50 px-2 py-1 text-xs font-medium text-sky-900">
            <CalendarCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {formatarDiaHora(lead.visita_agendada_em)} · {lead.visita_local || SALA_PROSPERA}
            </span>
          </p>
        )}
        {lead.retorno_em && (
          <p
            className={cn(
              "mt-1.5 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium",
              new Date(lead.retorno_em).getTime() <= Date.now() ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
            )}
          >
            <AlarmClock className="h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-1">Retorno {formatarDiaHora(lead.retorno_em)}</span>
          </p>
        )}

        <div className="mt-1.5 space-y-1 text-xs text-slate-500">
          {lead.empreendimento_nome && (
            <p className="flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 shrink-0" />
              <span className="line-clamp-1">{lead.empreendimento_nome}</span>
            </p>
          )}
          {lead.cidade && (
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="line-clamp-1">{lead.cidade}</span>
            </p>
          )}
          {(lead.renda_familiar || lead.fgts_saldo) && (
            <p className="flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5 shrink-0" />
              Renda {formatarMoeda(lead.renda_familiar)}
              {lead.fgts_saldo ? ` · FGTS ${formatarMoeda(lead.fgts_saldo)}` : ""}
            </p>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1">
          {lead.ia_ativa && (
            <span className="inline-flex items-center gap-1 rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">
              <Bot className="h-3 w-3" /> IA
            </span>
          )}
          {lead.triagem_concluida && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> Triado
            </span>
          )}
          {lead.possui_restricao_cpf && (
            <span className="inline-flex items-center gap-1 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700">
              <ShieldAlert className="h-3 w-3" /> Restrição
            </span>
          )}
          <span className="ml-auto text-[11px] text-slate-400">{tempoRelativo(lead.created_at)}</span>
        </div>

        {nomeCorretor && <p className="mt-1.5 text-[11px] text-slate-500">Corretor: {nomeCorretor}</p>}
      </Link>

      <div className="mt-3 flex gap-2">
        {podeAssumir ? (
          <button
            onClick={assumir}
            disabled={assumindo}
            className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-accent-500 text-xs font-semibold text-white hover:bg-accent-600 disabled:opacity-70"
          >
            {assumindo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Hand className="h-3.5 w-3.5" />}
            Assumir Lead
          </button>
        ) : (
          <select
            value={lead.etapa}
            onChange={(e) => onMover(e.target.value as EtapaFunil)}
            className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 text-xs text-slate-700 outline-none"
            aria-label="Mover para etapa"
          >
            {ETAPAS.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </select>
        )}
        {!podeAssumir && (
          <button
            onClick={onRetorno}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            title="Agendar retorno"
            aria-label="Agendar retorno"
          >
            <AlarmClock className="h-4 w-4" />
          </button>
        )}
        <a
          href={linkWhatsApp(lead.telefone)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-8 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
          title="Chamar no WhatsApp"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">WhatsApp</span>
        </a>
      </div>
    </article>
  );
}
