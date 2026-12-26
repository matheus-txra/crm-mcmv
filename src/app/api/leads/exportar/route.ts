import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { aplicarFiltrosLeads, type FiltrosLeads } from "@/lib/filtros-leads";
import { formatarTelefone } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ORIGENS: Record<string, string> = {
  meta_ads: "Meta Ads",
  meta_teste: "Teste da Meta",
  whatsapp: "WhatsApp",
  manual: "Manual",
  indicacao: "Indicação",
  site: "Site",
};

type Linha = {
  created_at: string;
  nome: string;
  telefone: string;
  email: string | null;
  cidade: string | null;
  origem: string;
  empreendimento: { nome: string } | null;
  corretor: { nome: string } | null;
};

/**
 * Exporta os leads para Excel com os mesmos filtros da tela de Leads.
 * O corretor só recebe os próprios leads (regra do banco); o gestor recebe todos.
 */
export async function GET(req: NextRequest) {
  const { supabase, isAdmin } = await getUsuarioAtual();
  const f = Object.fromEntries(req.nextUrl.searchParams.entries()) as FiltrosLeads;

  const linhas: Linha[] = [];
  const LOTE = 1000;
  for (let inicio = 0; inicio < 20000; inicio += LOTE) {
    let consulta = supabase
      .from("leads")
      .select(
        "created_at, nome, telefone, email, cidade, origem, empreendimento:empreendimentos(nome), corretor:profiles!leads_corretor_id_fkey(nome)"
      )
      .order("created_at", { ascending: false })
      .range(inicio, inicio + LOTE - 1);
    consulta = aplicarFiltrosLeads(consulta, f, isAdmin);
    const { data, error } = await consulta;
    if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
    linhas.push(...((data ?? []) as unknown as Linha[]));
    if (!data || data.length < LOTE) break;
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "CRM Prospera";
  const ws = wb.addWorksheet("Leads", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Data", key: "data", width: 18, style: { numFmt: "dd/mm/yyyy hh:mm" } },
    { header: "Nome", key: "nome", width: 32 },
    { header: "Telefone", key: "telefone", width: 18 },
    { header: "E-mail", key: "email", width: 30 },
    { header: "Cidade", key: "cidade", width: 18 },
    { header: "Empreendimento", key: "empreendimento", width: 28 },
    { header: "Origem", key: "origem", width: 14 },
    { header: "Corretor", key: "corretor", width: 22 },
  ];

  for (const l of linhas) {
    // Excel não guarda fuso: grava a data já no horário de Brasília
    const data = new Date(new Date(l.created_at).getTime() - 3 * 3600_000);
    ws.addRow({
      data,
      nome: l.nome,
      telefone: formatarTelefone(l.telefone),
      email: l.email ?? "",
      cidade: l.cidade ?? "",
      empreendimento: l.empreendimento?.nome ?? "",
      origem: ORIGENS[l.origem] ?? l.origem,
      corretor: l.corretor?.nome ?? "",
    });
  }

  const cab = ws.getRow(1);
  cab.font = { bold: true, color: { argb: "FFFFFFFF" } };
  cab.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF233A30" } };
  cab.alignment = { vertical: "middle" };
  cab.height = 22;
  ws.autoFilter = { from: "A1", to: "H1" };

  const buffer = await wb.xlsx.writeBuffer();
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="leads-prospera-${hoje}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
