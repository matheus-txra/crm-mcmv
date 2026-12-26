import type { Metadata } from "next";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { KanbanBoard, type LeadCard } from "@/components/kanban/kanban-board";
import type { Profile } from "@/types/database";

export const metadata: Metadata = { title: "Funil" };
export const dynamic = "force-dynamic";

// Aprovados e perdidos aparecem só dos últimos 30 dias, para o quadro não pesar.
const DIAS_FECHADOS = 30;

export default async function FunilPage({ searchParams }: { searchParams: Promise<{ corretor?: string }> }) {
  const { supabase, profile, isAdmin } = await getUsuarioAtual();
  const { corretor } = await searchParams;

  const limiteFechados = new Date(Date.now() - DIAS_FECHADOS * 86400_000).toISOString();
  const campos =
    "id, nome, telefone, cidade, etapa, status_aceite, prazo_aceite, corretor_id, faixa_mcmv, renda_familiar, fgts_saldo, possui_restricao_cpf, ia_ativa, triagem_concluida, created_at, updated_at, origem, visita_agendada_em, visita_local, retorno_em, retorno_nota, empreendimento:empreendimentos(nome)";

  let abertos = supabase
    .from("leads")
    .select(campos)
    .not("etapa", "in", "(aprovado,perdido)")
    .order("created_at", { ascending: false })
    .limit(1500);
  let fechados = supabase
    .from("leads")
    .select(campos)
    .in("etapa", ["aprovado", "perdido"])
    .gte("updated_at", limiteFechados)
    .order("updated_at", { ascending: false })
    .limit(500);

  if (isAdmin && corretor) {
    abertos = abertos.eq("corretor_id", corretor);
    fechados = fechados.eq("corretor_id", corretor);
  }

  const [{ data: a }, { data: f }, { data: corretoresData }] = await Promise.all([
    abertos,
    fechados,
    supabase.from("profiles").select("id, nome").eq("role", "corretor").order("ordem_roleta"),
  ]);

  const leads = [...(a ?? []), ...(f ?? [])].map((l: any) => ({
    ...l,
    empreendimento_nome: Array.isArray(l.empreendimento) ? l.empreendimento[0]?.nome ?? null : l.empreendimento?.nome ?? null,
  })) as LeadCard[];

  return (
    <KanbanBoard
      leadsIniciais={leads}
      corretores={(corretoresData ?? []) as Pick<Profile, "id" | "nome">[]}
      usuarioId={profile.id}
      isAdmin={isAdmin}
      filtroCorretor={isAdmin ? corretor ?? "" : ""}
    />
  );
}
