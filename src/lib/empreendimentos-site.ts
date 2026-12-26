import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export interface EmpreendimentoSite {
  id: string;
  nome: string;
  cidade: string;
  bairro: string | null;
  quartos: string | null;
  valor_min: number | null;
  descricao: string | null;
  destaques: string[];
  fotos: string[];
}

/** Empreendimentos marcados como "Mostrar no site" (e ativos). Nunca derruba a página. */
export async function empreendimentosDoSite(): Promise<EmpreendimentoSite[]> {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return [];
    const db = createAdminClient();
    const { data, error } = await db
      .from("empreendimentos")
      .select("id, nome, cidade, bairro, quartos, valor_min, descricao, destaques, fotos")
      .eq("ativo", true)
      .eq("mostrar_no_site", true)
      .order("cidade")
      .order("nome");
    if (error) throw error;
    return (data ?? []) as EmpreendimentoSite[];
  } catch (e) {
    console.error("[site] erro ao buscar empreendimentos", e);
    return [];
  }
}
