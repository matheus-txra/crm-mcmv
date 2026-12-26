"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bot, BotOff, Hand, Loader2, MessageCircle, Send, Trash2, UserCog } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ModalVisita } from "@/components/lead/agenda";
import {
  adicionarNota,
  alternarIALead,
  assumirLead,
  excluirNota,
  moverEtapa,
  reatribuirLead,
  salvarDadosLead,
  type EstadoForm,
} from "@/app/actions/leads";
import { ETAPAS, cn, formatarDataHora, linkWhatsApp, primeiroNome } from "@/lib/utils";
import type { EtapaFunil, Lead, LeadMensagem, LeadNota } from "@/types/database";

const inicial: EstadoForm = { ok: false, msg: null };
const inputCls =
  "h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";

/** Recarrega a página quando o lead ou a conversa mudam (Supabase Realtime). */
export function AtualizarAoVivo({ leadId }: { leadId: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const atualizar = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 600);
    };
    const canal = supabase
      .channel(`lead-${leadId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "leads", filter: `id=eq.${leadId}` }, atualizar)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "lead_mensagens", filter: `lead_id=eq.${leadId}` }, atualizar)
      .subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(canal);
    };
  }, [leadId, router]);

  return null;
}

// ---------------------------------------------------------------------
// Ações do cabeçalho
// ---------------------------------------------------------------------

export function AcoesLead({
  lead,
  podeAssumir,
  isAdmin,
  corretores,
  iaDisponivel,
}: {
  lead: Lead;
  podeAssumir: boolean;
  isAdmin: boolean;
  corretores: { id: string; nome: string }[];
  iaDisponivel: boolean;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [modalVisita, setModalVisita] = useState(false);

  const executar = (fn: () => Promise<{ ok: boolean; erro?: string }>) =>
    iniciar(async () => {
      setErro(null);
      const r = await fn();
      if (!r.ok) setErro(r.erro ?? "Algo deu errado.");
      else router.refresh();
    });

  const botao =
    "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60";

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        {podeAssumir && (
          <button
            onClick={() => executar(() => assumirLead(lead.id))}
            disabled={pendente}
            className={cn(botao, "bg-accent-500 text-white hover:bg-accent-600")}
          >
            {pendente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Hand className="h-4 w-4" />}
            Assumir Lead
          </button>
        )}

        <a
          href={linkWhatsApp(lead.telefone, `Olá, ${primeiroNome(lead.nome)}! Tudo bem?`)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(botao, "bg-emerald-600 text-white hover:bg-emerald-700")}
        >
          <MessageCircle className="h-4 w-4" /> Chamar no WhatsApp
        </a>

        {(iaDisponivel || lead.ia_ativa) && (
        <button
          onClick={() => {
            if (!lead.ia_ativa && !window.confirm("Reativar a IA? Ela volta a responder este cliente no WhatsApp.")) return;
            executar(() => alternarIALead(lead.id, !lead.ia_ativa));
          }}
          disabled={pendente}
          className={cn(botao, "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}
        >
          {lead.ia_ativa ? <BotOff className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
          {lead.ia_ativa ? "Desligar IA" : "Reativar IA"}
        </button>
        )}

        <select
          value={lead.etapa}
          disabled={pendente}
          onChange={(e) => {
            const etapa = e.target.value as EtapaFunil;
            let motivo: string | undefined;
            if (etapa === "perdido") {
              const r = window.prompt("Qual o motivo da perda?");
              if (!r?.trim()) {
                e.target.value = lead.etapa;
                return;
              }
              motivo = r;
            }
            if (etapa === "visita_agendada") {
              e.target.value = lead.etapa;
              setModalVisita(true);
              return;
            }
            executar(() => moverEtapa(lead.id, etapa, motivo));
          }}
          className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-700 outline-none"
          aria-label="Etapa do funil"
        >
          {ETAPAS.map((e) => (
            <option key={e.id} value={e.id}>
              {e.label}
            </option>
          ))}
        </select>

        {isAdmin && corretores.length > 0 && (
          <label className="inline-flex items-center gap-2">
            <UserCog className="h-4 w-4 text-slate-500" />
            <select
              defaultValue=""
              disabled={pendente}
              onChange={(e) => {
                const id = e.target.value;
                e.target.value = "";
                if (!id) return;
                const nome = corretores.find((c) => c.id === id)?.nome;
                if (!window.confirm(`Passar este lead para ${nome}? Ele recebe aviso no WhatsApp.`)) return;
                executar(() => reatribuirLead(lead.id, id));
              }}
              className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-700 outline-none"
              aria-label="Passar para outro corretor"
            >
              <option value="">Passar para…</option>
              {corretores
                .filter((c) => c.id !== lead.corretor_id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
      {modalVisita && (
        <ModalVisita
          leadId={lead.id}
          nome={lead.nome}
          visitaAtual={lead.visita_agendada_em}
          localAtual={lead.visita_local}
          onFechar={() => setModalVisita(false)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Conversa
// ---------------------------------------------------------------------

export function Conversa({ mensagens }: { mensagens: LeadMensagem[] }) {
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fim.current?.scrollIntoView({ block: "nearest" });
  }, [mensagens.length]);

  if (mensagens.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-500">Nenhuma mensagem ainda.</p>;
  }

  return (
    <div className="scroll-fino max-h-[28rem] space-y-2 overflow-y-auto rounded-lg bg-[#efeae2] p-3">
      {mensagens.map((m) => {
        if (m.autor === "sistema") {
          return (
            <p key={m.id} className="mx-auto w-fit max-w-[90%] rounded-md bg-white/80 px-2 py-1 text-center text-[11px] text-slate-600">
              {m.conteudo} · {formatarDataHora(m.created_at)}
            </p>
          );
        }
        const doCliente = m.direcao === "entrada";
        return (
          <div key={m.id} className={cn("flex", doCliente ? "justify-start" : "justify-end")}>
            <div
              className={cn(
                "max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm",
                doCliente ? "bg-white text-slate-800" : "bg-[#d9fdd3] text-slate-800"
              )}
            >
              {!doCliente && (
                <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-violet-700">
                  {m.autor === "ia" ? (
                    <>
                      <Bot className="h-3 w-3" /> IA
                    </>
                  ) : (
                    "Corretor"
                  )}
                </p>
              )}
              <p className="whitespace-pre-wrap break-words">{m.conteudo}</p>
              <p className="mt-1 text-right text-[10px] text-slate-500">
                {formatarDataHora(m.created_at)}
                {(m.metadados as { erro_envio?: string } | null)?.erro_envio ? " · não entregue" : ""}
              </p>
            </div>
          </div>
        );
      })}
      <div ref={fim} />
    </div>
  );
}

// ---------------------------------------------------------------------
// Dados MCMV
// ---------------------------------------------------------------------

function triValor(v: boolean | null) {
  return v === true ? "sim" : v === false ? "nao" : "";
}

export function FormDadosLead({ lead, empreendimentos }: { lead: Lead; empreendimentos: { id: string; nome: string }[] }) {
  const [estado, acao, enviando] = useActionState(salvarDadosLead, inicial);

  const campo = (rotulo: string, filho: React.ReactNode) => (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{rotulo}</span>
      {filho}
    </label>
  );

  return (
    <form action={acao} className="space-y-3" key={lead.updated_at}>
      <input type="hidden" name="id" value={lead.id} />
      {campo("Nome", <input name="nome" defaultValue={lead.nome} className={inputCls} />)}
      <div className="grid grid-cols-2 gap-3">
        {campo("Renda familiar (R$)", <input name="renda_familiar" defaultValue={lead.renda_familiar ?? ""} inputMode="decimal" className={inputCls} />)}
        {campo("FGTS (R$)", <input name="fgts_saldo" defaultValue={lead.fgts_saldo ?? ""} inputMode="decimal" className={inputCls} />)}
        {campo("Entrada (R$)", <input name="valor_entrada" defaultValue={lead.valor_entrada ?? ""} inputMode="decimal" className={inputCls} />)}
        {campo("Faixa (calculada)", <input value={lead.faixa_mcmv ? `Faixa ${lead.faixa_mcmv}` : "—"} readOnly className={cn(inputCls, "bg-slate-50 text-slate-500")} />)}
        {campo(
          "Restrição no CPF",
          <select name="possui_restricao_cpf" defaultValue={triValor(lead.possui_restricao_cpf)} className={inputCls}>
            <option value="">Não informado</option>
            <option value="nao">Não</option>
            <option value="sim">Sim</option>
          </select>
        )}
        {campo(
          "Já tem imóvel",
          <select name="possui_imovel" defaultValue={triValor(lead.possui_imovel)} className={inputCls}>
            <option value="">Não informado</option>
            <option value="nao">Não</option>
            <option value="sim">Sim</option>
          </select>
        )}
      </div>
      {campo(
        "Empreendimento",
        <select name="empreendimento_id" defaultValue={lead.empreendimento_id ?? ""} className={inputCls}>
          <option value="">Nenhum</option>
          {empreendimentos.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
      )}
      <div className="grid grid-cols-2 gap-3">
        {campo("Cidade", <input name="cidade" defaultValue={lead.cidade ?? ""} className={inputCls} />)}
        {campo("E-mail", <input name="email" type="email" defaultValue={lead.email ?? ""} className={inputCls} />)}
      </div>

      {estado.msg && (
        <p className={cn("rounded-lg px-3 py-2 text-sm", estado.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{estado.msg}</p>
      )}
      <button
        type="submit"
        disabled={enviando}
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand-700 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
      >
        {enviando && <Loader2 className="h-4 w-4 animate-spin" />} Salvar dados
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------
// Notas
// ---------------------------------------------------------------------

export function Notas({
  leadId,
  notas,
  usuarioId,
  isAdmin,
}: {
  leadId: string;
  notas: (LeadNota & { autor_nome: string })[];
  usuarioId: string;
  isAdmin: boolean;
}) {
  const [estado, acao, enviando] = useActionState(adicionarNota, inicial);
  const [pendente, iniciar] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const tratado = useRef<EstadoForm | null>(null);

  useEffect(() => {
    if (estado.ok && tratado.current !== estado) {
      tratado.current = estado;
      form.current?.reset();
    }
  }, [estado]);

  return (
    <div className="space-y-3">
      <form ref={form} action={acao} className="flex gap-2">
        <input type="hidden" name="lead_id" value={leadId} />
        <textarea
          name="conteudo"
          rows={2}
          placeholder="Ex.: cliente prefere contato à tarde; vai juntar renda com a esposa…"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <button
          type="submit"
          disabled={enviando}
          className="flex w-11 items-center justify-center rounded-lg bg-brand-700 text-white hover:bg-brand-800 disabled:opacity-60"
          aria-label="Salvar nota"
        >
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
      {estado.msg && !estado.ok && <p className="text-sm text-red-600">{estado.msg}</p>}

      {notas.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhuma nota ainda.</p>
      ) : (
        <ul className={cn("space-y-2", pendente && "opacity-60")}>
          {notas.map((n) => (
            <li key={n.id} className="rounded-lg bg-amber-50 p-3 text-sm ring-1 ring-amber-100">
              <p className="whitespace-pre-wrap text-slate-800">{n.conteudo}</p>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {n.autor_nome} · {formatarDataHora(n.created_at)}
                </span>
                {(n.autor_id === usuarioId || isAdmin) && (
                  <button
                    onClick={() => {
                      if (window.confirm("Excluir esta nota?")) iniciar(async () => void (await excluirNota(n.id, leadId)));
                    }}
                    className="rounded p-1 hover:bg-amber-100"
                    aria-label="Excluir nota"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
