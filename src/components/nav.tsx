"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { KanbanSquare, LayoutDashboard, Settings, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const ITENS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, admin: false },
  { href: "/funil", label: "Funil", icon: KanbanSquare, admin: false },
  { href: "/leads", label: "Leads", icon: Users, admin: false },
  { href: "/configuracoes", label: "Config.", labelLongo: "Configurações", icon: Settings, admin: true },
];

function ativo(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function NavPrincipal({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-1 px-3">
      {ITENS.filter((i) => isAdmin || !i.admin).map((i) => {
        const Icone = i.icon;
        const on = ativo(pathname, i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
              on ? "bg-white/10 text-white" : "text-brand-100 hover:bg-white/5 hover:text-white"
            )}
          >
            <Icone className={cn("h-5 w-5", on && "text-accent-400")} />
            {i.labelLongo ?? i.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function NavInferior({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const itens = ITENS.filter((i) => isAdmin || !i.admin);
  return (
    <nav
      className="pb-safe fixed inset-x-0 bottom-0 z-40 grid border-t border-slate-200 bg-white lg:hidden"
      style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }}
    >
      {itens.map((i) => {
        const Icone = i.icon;
        const on = ativo(pathname, i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
              on ? "text-accent-600" : "text-slate-500"
            )}
          >
            <Icone className="h-5 w-5" />
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
