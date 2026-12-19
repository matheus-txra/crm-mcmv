import { cn } from "@/lib/utils";

/** Blocos cinzas pulsando: aparecem na hora enquanto a tela carrega. */
export function Bloco({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-slate-200/80", className)} />;
}

export function EsqueletoPagina() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 lg:p-8" aria-busy="true" aria-label="Carregando">
      <div className="space-y-2">
        <Bloco className="h-7 w-48" />
        <Bloco className="h-4 w-64" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <Bloco className="mb-3 h-8 w-8" />
            <Bloco className="mb-2 h-6 w-16" />
            <Bloco className="h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Bloco key={i} className="h-10 w-full" />
          ))}
        </div>
        <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <Bloco key={i} className="h-5 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function EsqueletoFunil() {
  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col lg:h-dvh" aria-busy="true" aria-label="Carregando funil">
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-6">
        <Bloco className="h-6 w-16" />
        <Bloco className="h-9 w-60" />
      </div>
      <div className="flex flex-1 gap-3 overflow-hidden p-4 lg:px-6">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="w-[85vw] shrink-0 space-y-2 rounded-xl bg-slate-100 p-2 sm:w-72">
            <Bloco className="m-1 h-5 w-28" />
            {Array.from({ length: 3 - (i % 2) }).map((_, j) => (
              <div key={j} className="space-y-2 rounded-lg bg-white p-3 ring-1 ring-slate-200">
                <Bloco className="h-4 w-3/4" />
                <Bloco className="h-3 w-1/2" />
                <Bloco className="h-8 w-full" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EsqueletoLista() {
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 lg:p-8" aria-busy="true" aria-label="Carregando leads">
      <Bloco className="h-7 w-32" />
      <div className="grid grid-cols-2 gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 md:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 9 }).map((_, i) => (
          <Bloco key={i} className={cn("h-10", i === 0 && "col-span-2")} />
        ))}
      </div>
      <div className="space-y-2 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        {Array.from({ length: 8 }).map((_, i) => (
          <Bloco key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

export function EsqueletoLead() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-8" aria-busy="true" aria-label="Carregando lead">
      <Bloco className="h-4 w-28" />
      <div className="space-y-3 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <Bloco className="h-6 w-56" />
        <Bloco className="h-4 w-40" />
        <div className="flex gap-2">
          <Bloco className="h-10 w-40" />
          <Bloco className="h-10 w-44" />
          <Bloco className="h-10 w-32" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <Bloco className="h-80 w-full rounded-xl" />
          <Bloco className="h-40 w-full rounded-xl" />
        </div>
        <div className="space-y-4 lg:col-span-2">
          <Bloco className="h-96 w-full rounded-xl" />
          <Bloco className="h-40 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
