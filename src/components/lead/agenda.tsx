"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlarmClock, CalendarCheck, Check, Loader2, MapPin, X } from "lucide-react";
import { agendarRetorno, agendarVisita, concluirRetorno } from "@/app/actions/leads";
import { SALA_PROSPERA, cn, formatarDiaHora, paraHorarioBrasilia, primeiroNome } from "@/lib/utils";

const inputCls =
  "h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";

/** Agora no horário de Brasília, como Date "falso" (campos UTC = horário local de Brasília). */
function agoraBrasilia() {
  return new Date(Date.now() - 3 * 3600_000);
}
function paraInput(d: Date) {
  return d.toISOString().slice(0, 16);
}
function diaAs(diasAFrente: number, hora: number) {
  const d = agoraBrasilia();
  d.setUTCDate(d.getUTCDate() + diasAFrente);
  d.setUTCHours(hora, 0, 0, 0);
  return paraInput(d);
}

function Modal({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onFechar}>
      <div
        className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
          <button onClick={onFechar} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Visita agendada
// ---------------------------------------------------------------------

export function ModalVisita({
  leadId,
  nome,
  visitaAtual,
  localAtual,
  onFechar,
  onSalvo,
}: {
  leadId: string;
  nome: string;
  visitaAtual?: string | null;
  localAtual?: string | null;
  onFechar: () => void;
  onSalvo?: (r: { visita: string; local: string; aviso?: string }) => void;
}) {
  const router = useRouter();
  const outroInicial = !!localAtual && localAtual !== SALA_PROSPERA;
  const [quando, setQuando] = useState(visitaAtual ? paraHorarioBrasilia(visitaAtual) : diaAs(1, 10));
  const [tipoLocal, setTipoLocal] = useState<"sala" | "outro">(outroInicial ? "outro" : "sala");
  const [outro, setOutro] = useState(outroInicial ? localAtual ?? "" : "");
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function salvar() {
    const local = tipoLocal === "sala" ? SALA_PROSPERA : outro.trim();
    if (tipoLocal === "outro" && !local) return setErro("Escreva onde vai ser a visita.");
    setErro(null);
    iniciar(async () => {
      const r = await agendarVisita(leadId, quando, local);
      if (!r.ok) return setErro(r.erro ?? "Não foi possível agendar.");
      onSalvo?.({ visita: new Date(`${quando}:00-03:00`).toISOString(), local, aviso: r.aviso });
      router.refresh();
      if (r.aviso) setAviso(r.aviso);
      else onFechar();
    });
  }

  if (aviso) {
    return (
      <Modal titulo="Visita agendada" onFechar={onFechar}>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{aviso}</p>
        <p className="mt-2 text-sm text-slate-600">A visita foi salva. Se precisar, combine o horário da sala com o colega.</p>
        <button onClick={onFechar} className="mt-4 h-10 w-full rounded-lg bg-brand-700 text-sm font-semibold text-white hover:bg-brand-800">
          Entendi
        </button>
      </Modal>
    );
  }

  return (
    <Modal titulo={`Visita com ${primeiroNome(nome)}`} onFechar={onFechar}>
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Data e horário</span>
          <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className={inputCls} />
        </label>

        <div>
          <span className="mb-1 block text-xs font-medium text-slate-600">Local</span>
          <div className="grid grid-cols-2 gap-2">
            {(["sala", "outro"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTipoLocal(t)}
                className={cn(
                  "h-10 rounded-lg border text-sm font-medium",
                  tipoLocal === t ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-300 text-slate-600 hover:bg-slate-50"
                )}
              >
                {t === "sala" ? SALA_PROSPERA : "Outro"}
              </button>
            ))}
          </div>
          {tipoLocal === "outro" && (
            <input
              value={outro}
              onChange={(e) => setOutro(e.target.value)}
              placeholder="Ex.: decorado do empreendimento, plantão…"
              className={cn(inputCls, "mt-2")}
              autoFocus
            />
          )}
        </div>

        {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

        <button
          onClick={salvar}
          disabled={salvando}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-700 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
        >
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck className="h-4 w-4" />}
          Salvar visita
        </button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Lembrete de retorno
// ---------------------------------------------------------------------

function opcoesRapidas() {
  const agora = agoraBrasilia();
  const emUmaHora = new Date(agora.getTime() + 60 * 60_000);
  emUmaHora.setUTCSeconds(0, 0);
  const opcoes: { rotulo: string; valor: string }[] = [{ rotulo: "Em 1 hora", valor: paraInput(emUmaHora) }];
  if (agora.getUTCHours() < 17) opcoes.push({ rotulo: "Hoje às 18h", valor: diaAs(0, 18) });
  opcoes.push({ rotulo: "Amanhã às 9h", valor: diaAs(1, 9) });
  opcoes.push({ rotulo: "Amanhã às 14h", valor: diaAs(1, 14) });
  opcoes.push({ rotulo: "Em 3 dias", valor: diaAs(3, 9) });
  opcoes.push({ rotulo: "Em 1 semana", valor: diaAs(7, 9) });
  return opcoes;
}

export function ModalRetorno({
  leadId,
  nome,
  retornoAtual,
  notaAtual,
  onFechar,
  onSalvo,
}: {
  leadId: string;
  nome: string;
  retornoAtual?: string | null;
  notaAtual?: string | null;
  onFechar: () => void;
  onSalvo?: (r: { retorno: string; nota: string }) => void;
}) {
  const router = useRouter();
  const [opcoes] = useState(opcoesRapidas);
  const [quando, setQuando] = useState(retornoAtual ? paraHorarioBrasilia(retornoAtual) : opcoes[0].valor);
  const [nota, setNota] = useState(notaAtual ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function salvar() {
    setErro(null);
    iniciar(async () => {
      const r = await agendarRetorno(leadId, quando, nota);
      if (!r.ok) return setErro(r.erro ?? "Não foi possível agendar.");
      onSalvo?.({ retorno: new Date(`${quando}:00-03:00`).toISOString(), nota });
      router.refresh();
      onFechar();
    });
  }

  return (
    <Modal titulo={`Retorno para ${primeiroNome(nome)}`} onFechar={onFechar}>
      <div className="space-y-4">
        {retornoAtual && (
          <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
            Já existe um retorno para {formatarDiaHora(retornoAtual)}. O novo substitui o anterior.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {opcoes.map((o) => (
            <button
              key={o.rotulo}
              type="button"
              onClick={() => setQuando(o.valor)}
              className={cn(
                "h-10 rounded-lg border text-sm font-medium",
                quando === o.valor ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-300 text-slate-600 hover:bg-slate-50"
              )}
            >
              {o.rotulo}
            </button>
          ))}
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Ou escolha o dia e a hora</span>
          <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Observação (opcional)</span>
          <input
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={300}
            placeholder="Ex.: ligar depois que sair o resultado da simulação"
            className={inputCls}
          />
        </label>

        {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

        <button
          onClick={salvar}
          disabled={salvando}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-700 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
        >
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlarmClock className="h-4 w-4" />}
          Salvar lembrete
        </button>
        <p className="text-center text-xs text-slate-500">Você recebe uma notificação no celular na hora marcada.</p>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Resumo na página do lead
// ---------------------------------------------------------------------

export function PainelAgendaLead({
  leadId,
  nome,
  visita,
  local,
  emVisita,
  retorno,
  nota,
  abrirRetornoAoCarregar,
}: {
  leadId: string;
  nome: string;
  visita: string | null;
  local: string | null;
  emVisita: boolean;
  retorno: string | null;
  nota: string | null;
  abrirRetornoAoCarregar?: boolean;
}) {
  const router = useRouter();
  const [modal, setModal] = useState<"visita" | "retorno" | null>(abrirRetornoAoCarregar ? "retorno" : null);
  const [pendente, iniciar] = useTransition();
  const atrasado = retorno ? new Date(retorno).getTime() <= Date.now() : false;

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {emVisita && visita && (
        <button
          onClick={() => setModal("visita")}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-left text-sm text-sky-900 ring-1 ring-sky-100 hover:bg-sky-100"
        >
          <CalendarCheck className="h-4 w-4 shrink-0" />
          <span>
            <strong>Visita</strong> {formatarDiaHora(visita)} <MapPin className="mb-0.5 inline h-3.5 w-3.5" /> {local || SALA_PROSPERA}
          </span>
        </button>
      )}

      {retorno ? (
        <div
          className={cn(
            "inline-flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1",
            atrasado ? "bg-red-50 text-red-800 ring-red-100" : "bg-amber-50 text-amber-900 ring-amber-100"
          )}
        >
          <AlarmClock className="h-4 w-4 shrink-0" />
          <span>
            <strong>Retorno</strong> {formatarDiaHora(retorno)}
            {nota ? ` · ${nota}` : ""}
          </span>
          <button
            onClick={() =>
              iniciar(async () => {
                await concluirRetorno(leadId);
                router.refresh();
              })
            }
            disabled={pendente}
            className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
          >
            {pendente ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Feito
          </button>
          <button
            onClick={() => setModal("retorno")}
            className="rounded-md bg-white px-2 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
          >
            Reagendar
          </button>
        </div>
      ) : (
        <button
          onClick={() => setModal("retorno")}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <AlarmClock className="h-4 w-4" /> Agendar retorno
        </button>
      )}

      {modal === "visita" && (
        <ModalVisita leadId={leadId} nome={nome} visitaAtual={visita} localAtual={local} onFechar={() => setModal(null)} />
      )}
      {modal === "retorno" && (
        <ModalRetorno
          leadId={leadId}
          nome={nome}
          retornoAtual={retorno}
          notaAtual={nota}
          onFechar={() => {
            setModal(null);
            if (abrirRetornoAoCarregar) router.replace(`/leads/${leadId}`);
          }}
        />
      )}
    </div>
  );
}
