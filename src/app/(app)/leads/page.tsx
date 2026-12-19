import type { Metadata } from "next";
import Link from "next/link";
import { Bot, ChevronLeft, ChevronRight, Filter, MessageCircle, Search, ShieldAlert, X } from "lucide-react";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { ETAPAS, cn, formatarMoeda, formatarTelefone, labelEtapa, linkWhatsApp, tempoRelativo } from "@/lib/utils";
import type { EtapaFunil, Lead } from "@/types/database";

export const metadata: Metadata = { title: "Leads" };
export const dynamic = "force-dynamic";

const POR_PAGINA = 50;

type Filtros = {
  q?: string;
  corretor?: string;
  etapa?: string;
  empreendimento?: string;
  faixa?: string;
  renda_min?: string;
  renda_max?: string;
  fgts?: string;
  sem_restricao?: string;
  pagina?: string;
};

type LinhaLead = Pick<
  Lead,
  | "id"
  | "nome"
  | "telefone"
  | "cidade"
  | "etapa"
  | "status_aceite"
  | "corretor_id"
  | "faixa_mcmv"
  | "renda_familiar"
  | "fgts_saldo"
  | "possui_restricao_cpf"
  | "ia_ativa"
  | "created_at"
> & { empreendimento: { nome: string } | null; corretor: { nome: string } | null };

function numero(v?: string) {
  if (!v) return null;
  const n = Number(v.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Filtros> }) {
  const { supabase, isAdmin } = await getUsuarioAtual();
  const f = await searchParams;
  const pagina = Math.max(1, Number(f.pagina) || 1);

  let consulta = supabase
    .from("leads")
    .select(
      "id, nome, telefone, cidade, etapa, status_aceite, corretor_id, faixa_mcmv, renda_familiar, fgts_saldo, possui_restricao_cpf, ia_ativa, created_at, empreendimento:empreendimentos(nome), corretor:profiles!leads_corretor_id_fkey(nome)",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);

  const q = (f.q ?? "").trim().replace(/[,()%*]/g, " ").trim();
  if (q) {
    const digitos = q.replace(/\D/g, "");
    consulta =
      digitos.length >= 4
        ? consulta.or(`nome.ilike.%${q}%,telefone.ilike.%${digitos}%`)
        : consulta.ilike("nome", `%${q}%`);
  }
  if (isAdmin && f.corretor) consulta = f.corretor === "nenhum" ? consulta.is("corretor_id", null) : consulta.eq("corretor_id", f.corretor);
  if (f.etapa && ETAPAS.some((e) => e.id === f.etapa)) consulta = consulta.eq("etapa", f.etapa as EtapaFunil);
  if (f.empreendimento) consulta = consulta.eq("empreendimento_id", f.empreendimento);
  if (f.faixa && ["1", "2", "3", "4"].includes(f.faixa)) consulta = consulta.eq("faixa_mcmv", Number(f.faixa));
  const rMin = numero(f.renda_min);
  const rMax = numero(f.renda_max);
  if (rMin) consulta = consulta.gte("renda_familiar", rMin);
  if (rMax) consulta = consulta.lte("renda_familiar", rMax);
  if (f.fgts === "sim") consulta = consulta.gt("fgts_saldo", 0);
  if (f.sem_restricao === "sim") consulta = consulta.eq("possui_restricao_cpf", false);

  const [{ data, count, error }, { data: corretores }, { data: empreendimentos }] = await Promise.all([
    consulta,
    supabase.from("profiles").select("id, nome").eq("role", "corretor").order("ordem_roleta"),
    supabase.from("empreendimentos").select("id, nome").order("nome"),
  ]);

  const leads = (data ?? []) as unknown as LinhaLead[];
  const total = count ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const temFiltro = Object.entries(f).some(([k, v]) => k !== "pagina" && v);

  const linkPagina = (p: number) => {
    const params = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => v && k !== "pagina" && params.set(k, v));
    params.set("pagina", String(p));
    return `/leads?${params.toString()}`;
  };

  const selectCls = "h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm outline-none focus:border-brand-500";
  const inputCls = "h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand-500";

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 lg:p-8">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 lg:text-2xl">Leads</h1>
          <p className="text-sm text-slate-500">{total} encontrado(s)</p>
        </div>
      </div>

      {/* Filtros (formulário GET: funciona até sem JavaScript) */}
      <form method="get" className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
          <Filter className="h-4 w-4" /> Filtros
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          <div className="relative col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input name="q" defaultValue={f.q} placeholder="Nome ou telefone" className={cn(inputCls, "pl-9")} />
          </div>
          {isAdmin && (
            <select name="corretor" defaultValue={f.corretor ?? ""} className={selectCls}>
              <option value="">Corretor: todos</option>
              <option value="nenhum">Sem corretor</option>
              {(corretores ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          )}
          <select name="etapa" defaultValue={f.etapa ?? ""} className={selectCls}>
            <option value="">Etapa: todas</option>
            {ETAPAS.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </select>
          <select name="empreendimento" defaultValue={f.empreendimento ?? ""} className={selectCls}>
            <option value="">Empreendimento: todos</option>
            {(empreendimentos ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
          <select name="faixa" defaultValue={f.faixa ?? ""} className={selectCls}>
            <option value="">Faixa: todas</option>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                Faixa {n}
              </option>
            ))}
          </select>
          <input name="renda_min" defaultValue={f.renda_min} placeholder="Renda mín. (R$)" inputMode="numeric" className={inputCls} />
          <input name="renda_max" defaultValue={f.renda_max} placeholder="Renda máx. (R$)" inputMode="numeric" className={inputCls} />
          <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm">
            <input type="checkbox" name="fgts" value="sim" defaultChecked={f.fgts === "sim"} className="h-4 w-4 accent-brand-700" />
            Tem FGTS
          </label>
          <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm">
            <input type="checkbox" name="sem_restricao" value="sim" defaultChecked={f.sem_restricao === "sim"} className="h-4 w-4 accent-brand-700" />
            Sem restrição
          </label>
        </div>
        <div className="mt-3 flex gap-2">
          <button type="submit" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">
            <Search className="h-4 w-4" /> Filtrar
          </button>
          {temFiltro && (
            <Link href="/leads" className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">
              <X className="h-4 w-4" /> Limpar
            </Link>
          )}
        </div>
      </form>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Erro ao carregar: {error.message}</p>}

      {leads.length === 0 ? (
        <p className="rounded-xl bg-white p-10 text-center text-sm text-slate-500 shadow-sm ring-1 ring-slate-200">
          Nenhum lead encontrado.
        </p>
      ) : (
        <>
          {/* Celular: cartões */}
          <ul className="space-y-2 md:hidden">
            {leads.map((l) => (
              <li key={l.id} className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
                <div className="flex items-start gap-2">
                  <Link href={`/leads/${l.id}`} className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{l.nome}</p>
                    <p className="text-xs text-slate-500">
                      {formatarTelefone(l.telefone)} · {tempoRelativo(l.created_at)}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <BadgeEtapa etapa={l.etapa} />
                      {l.faixa_mcmv && <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700">Faixa {l.faixa_mcmv}</span>}
                      {l.possui_restricao_cpf && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700">Restrição</span>}
                    </div>
                    {isAdmin && <p className="mt-1 text-xs text-slate-500">{l.corretor?.nome ?? "Sem corretor"}</p>}
                  </Link>
                  <a href={linkWhatsApp(l.telefone)} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-emerald-600 p-2 text-white" aria-label="WhatsApp">
                    <MessageCircle className="h-4 w-4" />
                  </a>
                </div>
              </li>
            ))}
          </ul>

          {/* Computador: tabela */}
          <div className="hidden overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 md:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Lead</th>
                  <th className="px-3 py-3 font-medium">Etapa</th>
                  {isAdmin && <th className="px-3 py-3 font-medium">Corretor</th>}
                  <th className="px-3 py-3 font-medium">Empreendimento</th>
                  <th className="px-3 py-3 text-right font-medium">Renda</th>
                  <th className="px-3 py-3 font-medium">Faixa</th>
                  <th className="px-3 py-3 text-right font-medium">FGTS</th>
                  <th className="px-3 py-3 font-medium">Entrou</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/leads/${l.id}`} className="font-medium text-slate-900 hover:text-brand-600">
                        {l.nome}
                      </Link>
                      <p className="flex items-center gap-1 text-xs text-slate-500">
                        {formatarTelefone(l.telefone)}
                        {l.ia_ativa && <Bot className="h-3.5 w-3.5 text-violet-500" aria-label="IA ativa" />}
                        {l.possui_restricao_cpf && <ShieldAlert className="h-3.5 w-3.5 text-red-500" aria-label="Restrição no CPF" />}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <BadgeEtapa etapa={l.etapa} />
                      {l.status_aceite === "pendente" && <p className="mt-0.5 text-[11px] font-medium text-accent-600">Aguardando aceite</p>}
                    </td>
                    {isAdmin && <td className="px-3 py-3 text-slate-700">{l.corretor?.nome ?? <span className="text-red-600">Sem corretor</span>}</td>}
                    <td className="px-3 py-3 text-slate-700">{l.empreendimento?.nome ?? "—"}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatarMoeda(l.renda_familiar)}</td>
                    <td className="px-3 py-3">{l.faixa_mcmv ?? "—"}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatarMoeda(l.fgts_saldo)}</td>
                    <td className="px-3 py-3 text-xs text-slate-500">{tempoRelativo(l.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <a href={linkWhatsApp(l.telefone)} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-lg bg-emerald-600 p-2 text-white hover:bg-emerald-700" aria-label="WhatsApp">
                        <MessageCircle className="h-4 w-4" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {paginas > 1 && (
            <nav className="flex items-center justify-center gap-2 text-sm">
              {pagina > 1 && (
                <Link href={linkPagina(pagina - 1)} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 hover:bg-white">
                  <ChevronLeft className="h-4 w-4" /> Anterior
                </Link>
              )}
              <span className="text-slate-500">
                Página {pagina} de {paginas}
              </span>
              {pagina < paginas && (
                <Link href={linkPagina(pagina + 1)} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 hover:bg-white">
                  Próxima <ChevronRight className="h-4 w-4" />
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function BadgeEtapa({ etapa }: { etapa: EtapaFunil }) {
  const cor = ETAPAS.find((e) => e.id === etapa)?.cor ?? "bg-slate-400";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
      <span className={cn("h-1.5 w-1.5 rounded-full", cor)} />
      {labelEtapa(etapa)}
    </span>
  );
}
