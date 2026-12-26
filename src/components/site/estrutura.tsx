import Image from "next/image";
import Link from "next/link";
import { EMPRESA } from "@/lib/empresa";

export function TopoSite({ temEmpreendimentos, transparente = false }: { temEmpreendimentos: boolean; transparente?: boolean }) {
  return (
    <div className={transparente ? "relative" : "bg-brand-700"}>
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
        <Link href="/imobiliaria" aria-label="Página inicial">
          <Image src="/brand/logo-horizontal-branco.png" alt={EMPRESA.nomeFantasia} width={518} height={152} className="h-auto w-36 sm:w-44" priority />
        </Link>
        <nav className="flex items-center gap-1 text-sm sm:gap-2">
          {temEmpreendimentos && (
            <Link href="/imobiliaria/empreendimentos" className="hidden rounded-lg px-3 py-2 text-brand-100 hover:text-white sm:block">
              Empreendimentos
            </Link>
          )}
          <Link href="/imobiliaria#contato" className="hidden rounded-lg px-3 py-2 text-brand-100 hover:text-white sm:block">
            Contato
          </Link>
          <Link href="/login" className="rounded-lg border border-white/20 px-3 py-2 font-medium text-white hover:bg-white/10">
            Área do corretor
          </Link>
        </nav>
      </div>
    </div>
  );
}

export function RodapeSite() {
  return (
    <footer className="bg-brand-900 px-5 py-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] text-xs text-brand-200">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 pr-16 sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {new Date().getFullYear()} {EMPRESA.nomeFantasia} · {EMPRESA.razaoSocial} · CNPJ {EMPRESA.cnpj} · CRECI {EMPRESA.creci}
        </p>
        <div className="flex gap-4">
          <a href={EMPRESA.instagram} target="_blank" rel="noopener noreferrer" className="hover:text-white">
            Instagram
          </a>
          <Link href="/privacidade" className="hover:text-white">
            Política de Privacidade
          </Link>
          <Link href="/login" className="hover:text-white">
            Área do corretor
          </Link>
        </div>
      </div>
    </footer>
  );
}
