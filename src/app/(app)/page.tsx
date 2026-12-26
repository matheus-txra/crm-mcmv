import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  CalendarCheck,
  MapPin,
  CheckCircle2,
  Clock,
  Inbox,
  Timer,
  Trophy,
  TrendingUp,
  UserX,
} from "lucide-react";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { ETAPAS, SALA_PROSPERA, cn, formatarHora } from "@/lib/utils";
import { CartaoNotificacoes } from "@/components/notificacoes";
import type { EtapaFunil, MetricasGerais, RankingCorretor } from "@/types/database";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const PERIODOS = [
  { id: "hoje", label: "Hoje" },
  { id: "7d", label: "7 dias" },
  { id: "mes", label: "Este mês" },
  { id: "30d", label: "30 dias" },
] as const;

type Periodo = (typeof PERIODOS)[number]["id"];

/** Início do período no fuso de São Paulo. */
function inicioPeriodo(p: Periodo): Date {
  const agoraSP = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const offsetMs = new Date().getTime() - agoraSP.getTime();
  const d = new Date(agoraSP);
  d.setHours(0, 0, 0, 0);
  if (p === "7d") d.setDate(d.getDate() - 6);
  if (p === "30d") d.setDate(d.getDate() - 29);
  if (p === "mes") d.setDate(1);
  return new Date(d.getTime() + offsetMs);
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { supabase, profile, isAdmin } = await getUsuarioAtual();
  const { periodo: p } = await searchParams;
  const periodo: Periodo = PERIODOS.some((x) => x.id === p) ? (p as Periodo) : "mes";
  const desde = inicioPeriodo(periodo).toISOString();
  const ate = new Date(Date.now() + 60_000).toISOString();

  const hojeInicio = inicioPeriodo("hoje");
  const [{ data: metricasData }, { data: rankingData }, { data: etapasData }, { data: configData }, { data: visitasData }] = await Promise.all([
    supabase.rpc("metricas_gerais", { p_desde: desde, p_ate: ate }),
    supabase.rpc("ranking_corretores", { p_desde: desde, p_ate: ate }),
    supabase.from("leads").select("etapa").gte("created_at", desde).limit(20000),
    supabase.from("configuracoes").select("ia_ativa_global, tempo_limite_aceite_min").eq("id", 1).single(),
    supabase.rpc("agenda_visitas", {
      p_de: hojeInicio.toISOString(),
      p_ate: new Date(hojeInicio.getTime() + 7 * 86400_000).toISOString(),
    }),
  ]);

  type Visita = { lead_id: string; cliente: string; visita_em: string; local: string; corretor: string | null; corretor_id: string | null };
  const visitas = (visitasData ?? []) as Visita[];
  const diasVisita = new Map<string, Visita[]>();
  for (const v of visitas) {
    const dia = new Date(v.visita_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit" });
    diasVisita.set(dia, [...(diasVisita.get(dia) ?? []), v]);
  }
  const hojeRotulo = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit" });

  const m = ((metricasData as MetricasGerais[] | null)?.[0] ?? {}) as Partial<MetricasGerais>;
  const ranking = (rankingData ?? []) as RankingCorretor[];
  const porEtapa = new Map<EtapaFunil, number>();
  for (const l of (etapasData ?? []) as { etapa: EtapaFunil }[]) {
    porEtapa.set(l.etapa, (porEtapa.get(l.etapa) ?? 0) + 1);
  }
  const totalEtapas = Math.max(1, ...Array.from(porEtapa.values()));

  const cards = [
    { label: "Leads no período", valor: m.total_leads ?? 0, icon: Inbox, cor: "text-brand-600 bg-brand-50" },
    { label: "Leads hoje", valor: m.leads_hoje ?? 0, icon: TrendingUp, cor: "text-accent-600 bg-accent-50" },
    {
      label: "Aguardando aceite",
      valor: m.pendentes_aceite ?? 0,
      icon: Clock,
      cor: (m.pendentes_aceite ?? 0) > 0 ? "text-accent-700 bg-accent-100" : "text-slate-600 bg-slate-100",
      href: "/funil",
    },
    {
      label: "Aceite no prazo",
      valor: m.taxa_aceite_prazo !== null && m.taxa_aceite_prazo !== undefined ? `${m.taxa_aceite_prazo}%` : "—",
      icon: Timer,
      cor: "text-brand-600 bg-brand-50",
    },
    {
      label: "Tempo médio de aceite",
      valor: m.tempo_medio_aceite_min !== null && m.tempo_medio_aceite_min !== undefined ? `${m.tempo_medio_aceite_min} min` : "—",
      icon: Clock,
      cor: "text-slate-600 bg-slate-100",
    },
    { label: "Em triagem com a IA", valor: m.em_triagem_ia ?? 0, icon: Bot, cor: "text-violet-600 bg-violet-50" },
    { label: "Aprovados", valor: m.aprovados ?? 0, icon: CheckCircle2, cor: "text-emerald-700 bg-emerald-50" },
    { label: "Perdidos", valor: m.perdidos ?? 0, icon: UserX, cor: "text-slate-500 bg-slate-100" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 lg:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 lg:text-2xl">Olá, {profile.nome.split(" ")[0]}!</h1>
          <p className="text-sm text-slate-500">
            {isAdmin ? "Visão geral da imobiliária" : "Seus resultados"} · IA{" "}
            <span className={configData?.ia_ativa_global ? "font-medium text-emerald-700" : "font-medium text-red-600"}>
              {configData?.ia_ativa_global ? "ligada" : "desligada"}
            </span>
          </p>
        </div>

        <div className="flex gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
          {PERIODOS.map((x) => (
            <Link
              key={x.id}
              href={`/?periodo=${x.id}`}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium",
                periodo === x.id ? "bg-brand-700 text-white" : "text-slate-600 hover:bg-slate-100"
              )}
            >
              {x.label}
            </Link>
          ))}
        </div>
      </div>

      <CartaoNotificacoes />

      {/* Agenda de visitas (todos os corretores veem) */}
      <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <CalendarCheck className="h-4 w-4 text-brand-600" /> Agenda de visitas · próximos 7 dias
        </h2>
        {visitas.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nenhuma visita agendada.</p>
        ) : (
          <div className="mt-3 space-y-4">
            {Array.from(diasVisita.entries()).map(([dia, lista]) => (
              <div key={dia}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {dia === hojeRotulo ? `Hoje · ${dia}` : dia}
                </p>
                <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-100">
                  {lista.map((v) => {
                    const conteudo = (
                      <>
                        <span className="w-12 shrink-0 font-semibold text-slate-900">{formatarHora(v.visita_em)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-slate-800">{v.cliente}</span>
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span className={cn("truncate", v.local === SALA_PROSPERA && "font-medium text-brand-700")}>{v.local}</span>
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-xs text-slate-500">{v.corretor ?? "—"}</span>
                      </>
                    );
                    const meu = isAdmin || v.corretor_id === profile.id;
                    return (
                      <li key={v.lead_id}>
                        {meu ? (
                          <Link href={`/leads/${v.lead_id}`} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                            {conteudo}
                          </Link>
                        ) : (
                          <div className="flex items-center gap-3 px-3 py-2 text-sm">{conteudo}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {isAdmin && (m.sem_corretor ?? 0) > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <strong>{m.sem_corretor} lead(s) sem corretor.</strong> Todos estavam pausados quando chegaram. Ative alguém
            na roleta em <Link href="/configuracoes" className="underline">Configurações</Link>.
          </p>
        </div>
      )}

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => {
          const Icone = c.icon;
          const conteudo = (
            <div className="h-full rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className={cn("mb-3 inline-flex rounded-lg p-2", c.cor)}>
                <Icone className="h-4 w-4" />
              </div>
              <p className="text-2xl font-semibold text-slate-900">{c.valor}</p>
              <p className="text-xs text-slate-500">{c.label}</p>
            </div>
          );
          return c.href ? (
            <Link key={c.label} href={c.href} className="transition hover:opacity-90">
              {conteudo}
            </Link>
          ) : (
            <div key={c.label}>{conteudo}</div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Ranking */}
        <section className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200 lg:col-span-3">
          <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
            <Trophy className="h-4 w-4 text-accent-500" />
            <h2 className="text-sm font-semibold text-slate-900">Ranking dos corretores</h2>
          </header>

          {ranking.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">Nenhum corretor cadastrado ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="px-4 py-2 font-medium">#</th>
                    <th className="px-2 py-2 font-medium">Corretor</th>
                    <th className="px-2 py-2 text-right font-medium">Leads</th>
                    <th className="px-2 py-2 text-right font-medium">No prazo</th>
                    <th className="px-2 py-2 text-right font-medium">Visitas</th>
                    <th className="px-4 py-2 text-right font-medium">Aprovados</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((r, i) => (
                    <tr
                      key={r.corretor_id}
                      className={cn("border-t border-slate-100", r.corretor_id === profile.id && "bg-accent-50/60")}
                    >
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                            i === 0 ? "bg-accent-500 text-white" : "bg-slate-100 text-slate-600"
                          )}
                        >
                          {i + 1}
                        </span>
                      </td>
                      <td className="px-2 py-3">
                        <p className="font-medium text-slate-900">{r.nome}</p>
                        {r.pausado_roleta && <p className="text-xs text-amber-600">Pausado na roleta</p>}
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums">{r.total_leads}</td>
                      <td className="px-2 py-3 text-right tabular-nums">
                        {r.taxa_aceite_prazo !== null ? `${r.taxa_aceite_prazo}%` : "—"}
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums">{r.visitas}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">{r.aprovados}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Funil por etapa */}
        <section className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <header className="border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Leads do período por etapa</h2>
          </header>
          <ul className="space-y-3 p-4">
            {ETAPAS.map((e) => {
              const n = porEtapa.get(e.id) ?? 0;
              return (
                <li key={e.id}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-slate-600">{e.label}</span>
                    <span className="font-medium tabular-nums text-slate-900">{n}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100">
                    <div className={cn("h-2 rounded-full", e.cor)} style={{ width: `${(n / totalEtapas) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
