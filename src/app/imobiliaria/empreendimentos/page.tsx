import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, Building2, Check, MapPin, MessageCircle } from "lucide-react";
import { linkWhatsEmpresa } from "@/lib/empresa";
import { empreendimentosDoSite, type EmpreendimentoSite } from "@/lib/empreendimentos-site";
import { formatarMoeda } from "@/lib/utils";
import { BotaoWhatsappFlutuante } from "@/components/site/botao-whatsapp";
import { RodapeSite, TopoSite } from "@/components/site/estrutura";

export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: "Empreendimentos Minha Casa Minha Vida — Imobiliária Prospera" },
  description: "Empreendimentos do Minha Casa Minha Vida em Porto Alegre e região metropolitana, separados por cidade.",
  robots: { index: true, follow: true },
};

function mensagem(e: EmpreendimentoSite) {
  return `Olá! Vim pelo site e quero saber mais sobre o empreendimento ${e.nome}${e.cidade ? `, em ${e.cidade}` : ""}.`;
}

export default async function EmpreendimentosPage({ searchParams }: { searchParams: Promise<{ cidade?: string }> }) {
  const { cidade: filtro } = await searchParams;
  const todos = await empreendimentosDoSite();
  const cidades = Array.from(new Set(todos.map((e) => e.cidade))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const cidadeAtiva = filtro && cidades.includes(filtro) ? filtro : null;
  const lista = cidadeAtiva ? todos.filter((e) => e.cidade === cidadeAtiva) : todos;
  const porCidade = new Map<string, EmpreendimentoSite[]>();
  for (const e of lista) porCidade.set(e.cidade, [...(porCidade.get(e.cidade) ?? []), e]);

  const chip = (ativo: boolean) =>
    ativo
      ? "rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white"
      : "rounded-full bg-white px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50";

  return (
    <div className="min-h-dvh bg-white text-slate-800">
      <header className="bg-brand-700 pt-[env(safe-area-inset-top)]">
        <TopoSite temEmpreendimentos={todos.length > 0} transparente />
        <section className="mx-auto max-w-6xl px-5 pb-12 pt-6 sm:pb-16">
          <h1 className="text-3xl font-bold text-white sm:text-4xl">Empreendimentos</h1>
          <p className="mt-2 max-w-xl text-brand-100">
            Opções do Minha Casa Minha Vida em Porto Alegre e região. Escolha a cidade e fale com a gente para saber valores e condições para o seu perfil.
          </p>
        </section>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-10">
        {todos.length === 0 ? (
          <div className="rounded-2xl bg-brand-50 p-8 text-center ring-1 ring-brand-100">
            <Building2 className="mx-auto h-8 w-8 text-brand-500" />
            <p className="mt-3 font-medium text-slate-800">Estamos atualizando a lista de empreendimentos.</p>
            <a
              href={linkWhatsEmpresa()}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-accent-500 px-5 font-semibold text-white hover:bg-accent-600"
            >
              <MessageCircle className="h-5 w-5" /> Falar no WhatsApp
            </a>
          </div>
        ) : (
          <>
            {cidades.length > 1 && (
              <nav className="flex flex-wrap gap-2" aria-label="Filtrar por cidade">
                <Link href="/imobiliaria/empreendimentos" className={chip(!cidadeAtiva)} scroll={false}>
                  Todas
                </Link>
                {cidades.map((c) => (
                  <Link key={c} href={`/imobiliaria/empreendimentos?cidade=${encodeURIComponent(c)}`} className={chip(cidadeAtiva === c)} scroll={false}>
                    {c}
                  </Link>
                ))}
              </nav>
            )}

            <div className="mt-8 space-y-12">
              {Array.from(porCidade.entries()).map(([cidade, emps]) => (
                <section key={cidade}>
                  <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl">
                    <MapPin className="h-5 w-5 text-accent-600" /> {cidade}
                  </h2>
                  <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {emps.map((e) => (
                      <li key={e.id} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
                        {e.fotos[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={e.fotos[0]} alt={e.nome} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                        ) : (
                          <div className="flex aspect-[4/3] items-center justify-center bg-brand-50">
                            <Building2 className="h-10 w-10 text-brand-300" />
                          </div>
                        )}
                        <div className="flex flex-1 flex-col p-5">
                          <h3 className="text-lg font-semibold text-slate-900">{e.nome}</h3>
                          <p className="mt-0.5 text-sm text-slate-500">{[e.bairro, e.cidade].filter(Boolean).join(" · ")}</p>

                          <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium">
                            {e.quartos && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-brand-700">
                                <BedDouble className="h-3.5 w-3.5" /> {e.quartos}
                              </span>
                            )}
                            {e.valor_min ? (
                              <span className="rounded-full bg-accent-50 px-2.5 py-1 text-accent-700">A partir de {formatarMoeda(e.valor_min)}</span>
                            ) : null}
                          </div>

                          {e.descricao && <p className="mt-3 text-sm text-slate-600">{e.descricao}</p>}

                          {e.destaques.length > 0 && (
                            <ul className="mt-3 space-y-1 text-sm text-slate-700">
                              {e.destaques.slice(0, 5).map((d) => (
                                <li key={d} className="flex gap-2">
                                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" /> {d}
                                </li>
                              ))}
                            </ul>
                          )}

                          <div className="h-5 shrink-0" />
                          <a
                            href={linkWhatsEmpresa(mensagem(e))}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-auto inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-accent-500 font-semibold text-white hover:bg-accent-600"
                          >
                            <MessageCircle className="h-5 w-5" /> Quero saber mais
                          </a>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </main>

      <RodapeSite />
      <BotaoWhatsappFlutuante
        mensagem={cidadeAtiva ? `Olá! Vim pelo site e quero saber dos empreendimentos em ${cidadeAtiva}.` : undefined}
      />
    </div>
  );
}
