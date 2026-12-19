import Image from "next/image";
import { LogOut } from "lucide-react";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { sair } from "@/app/actions/auth";
import { NavPrincipal, NavInferior } from "@/components/nav";
import { AlertaLeadNovo, BotaoNotificacoes } from "@/components/notificacoes";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin } = await getUsuarioAtual();
  const iniciais = profile.nome
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="flex min-h-dvh bg-slate-50">
      {/* Menu lateral (computador) */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col bg-brand-700 text-white lg:flex">
        <div className="px-5 pb-6 pt-6">
          <Image
            src="/brand/logo-horizontal-branco.png"
            alt="Imobiliária Prospera"
            width={518}
            height={152}
            className="h-auto w-40"
            priority
          />
        </div>

        <NavPrincipal isAdmin={isAdmin} />

        <div className="mt-auto">
          <BotaoNotificacoes />
        </div>

        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-500 text-sm font-semibold">
              {iniciais || "?"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{profile.nome}</p>
              <p className="text-xs text-brand-200">{isAdmin ? "Gestor" : "Corretor"}</p>
            </div>
            <form action={sair}>
              <button
                type="submit"
                className="rounded-lg p-2 text-brand-200 hover:bg-white/10 hover:text-white"
                aria-label="Sair"
                title="Sair"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-slate-50">
        {/* Topo (celular) */}
        <header className="sticky top-0 z-30 flex items-center justify-between bg-brand-700 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] text-white lg:hidden">
          <Image
            src="/brand/logo-horizontal-branco.png"
            alt="Imobiliária Prospera"
            width={518}
            height={152}
            className="h-auto w-32"
            priority
          />
          <div className="flex items-center gap-2">
            <BotaoNotificacoes variante="topo" />
            <span className="text-xs text-brand-200">{profile.nome.split(" ")[0]}</span>
            <form action={sair}>
              <button type="submit" className="rounded-lg p-2 text-brand-200 hover:bg-white/10" aria-label="Sair">
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </header>

        <main className="flex-1 pb-24 lg:pb-0">{children}</main>
      </div>

      <AlertaLeadNovo usuarioId={profile.id} isAdmin={isAdmin} />

      {/* Barra inferior (celular) */}
      <NavInferior isAdmin={isAdmin} />
    </div>
  );
}
