import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Bell, Bot, Building2, Link2, Users } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { erroConfiguracaoPush, pushConfigurado } from "@/lib/push";
import { getUsuarioAtual } from "@/lib/supabase/server";
import { appUrl } from "@/lib/utils";
import {
  ConfigNotificacoes,
  CopiarTexto,
  FormConfiguracoes,
  FormEmpreendimento,
  FormNovoCorretor,
  ListaCorretores,
  ListaEmpreendimentos,
  ToggleIAGlobal,
} from "@/components/config/config-components";
import type { Configuracoes, Empreendimento, Profile } from "@/types/database";

export const metadata: Metadata = { title: "Configurações" };
export const dynamic = "force-dynamic";

export default async function ConfiguracoesPage() {
  const { supabase, isAdmin } = await getUsuarioAtual();
  if (!isAdmin) redirect("/");

  const [{ data: config }, { data: corretores }, { data: empreendimentos }] = await Promise.all([
    supabase.from("configuracoes").select("*").eq("id", 1).single(),
    supabase.from("profiles").select("*").eq("role", "corretor").order("ordem_roleta").order("id"),
    supabase.from("empreendimentos").select("*").order("ativo", { ascending: false }).order("nome"),
  ]);

  const { data: inscricoes } = await createAdminClient().from("push_inscricoes").select("user_id");
  const porUsuario = new Map<string, number>();
  for (const i of inscricoes ?? []) porUsuario.set(i.user_id as string, (porUsuario.get(i.user_id as string) ?? 0) + 1);

  const cfg = config as Configuracoes;
  const lista = (corretores ?? []) as Profile[];
  const emps = (empreendimentos ?? []) as Empreendimento[];
  const disponiveis = lista.filter((c) => c.ativo && !c.pausado_roleta).length;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 lg:p-8">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 lg:text-2xl">Configurações</h1>
        <p className="text-sm text-slate-500">Roleta, IA, corretores e empreendimentos. Só o gestor vê esta tela.</p>
      </div>

      {/* IA */}
      <Secao icone={<Bot className="h-4 w-4" />} titulo="Inteligência artificial">
        <ToggleIAGlobal ligada={cfg.ia_ativa_global} />
        <FormConfiguracoes config={cfg} />
      </Secao>

      {/* Notificações */}
      <Secao icone={<Bell className="h-4 w-4" />} titulo="Notificações no celular">
        <ConfigNotificacoes
          configurado={pushConfigurado()}
          erro={erroConfiguracaoPush()}
          aparelhos={((corretores ?? []) as Profile[])
            .filter((c) => c.ativo)
            .map((c) => ({ nome: c.nome, total: porUsuario.get(c.id) ?? 0 }))}
        />
      </Secao>

      {/* Corretores */}
      <Secao
        icone={<Users className="h-4 w-4" />}
        titulo="Roleta de corretores"
        extra={
          <span className={disponiveis === 0 ? "text-xs font-medium text-red-600" : "text-xs text-slate-500"}>
            {disponiveis} recebendo leads
          </span>
        }
      >
        <p className="text-sm text-slate-500">
          Os leads são distribuídos nesta ordem, um para cada. Corretor pausado não recebe leads novos, mas continua vendo
          os dele.
        </p>
        <ListaCorretores corretores={lista} />
        <FormNovoCorretor />
      </Secao>

      {/* Empreendimentos */}
      <Secao icone={<Building2 className="h-4 w-4" />} titulo="Empreendimentos">
        <p className="text-sm text-slate-500">
          Ligue cada empreendimento aos formulários da Meta (ID do formulário) para o lead já chegar com o
          empreendimento certo.
        </p>
        <ListaEmpreendimentos empreendimentos={emps} />
        <FormEmpreendimento />
      </Secao>

      {/* Integrações */}
      <Secao icone={<Link2 className="h-4 w-4" />} titulo="Endereços para as integrações">
        <div className="space-y-3 text-sm">
          <CopiarTexto
            rotulo="Webhook da Meta (Lead Ads)"
            valor={appUrl("/api/webhooks/meta")}
            ajuda="Cole em developers.facebook.com, no produto Webhooks > Page > leadgen, junto com o META_VERIFY_TOKEN."
          />
          <CopiarTexto
            rotulo="Webhook do WhatsApp"
            valor={`${appUrl("/api/webhooks/whatsapp")}?secret=SEU_WHATSAPP_WEBHOOK_SECRET`}
            ajuda="Cole no painel do provedor de WhatsApp (evento de mensagens recebidas). Troque o final pelo valor de WHATSAPP_WEBHOOK_SECRET."
          />
          <CopiarTexto
            rotulo="Repasse automático (agendador externo)"
            valor={`${appUrl("/api/cron/verificar-roleta")}?secret=SEU_CRON_SECRET`}
            ajuda="No plano gratuito da Vercel, cadastre este endereço no cron-job.org para rodar a cada 1 minuto. Troque o final pelo valor de CRON_SECRET."
          />
        </div>
      </Secao>
    </div>
  );
}

function Secao({
  icone,
  titulo,
  extra,
  children,
}: {
  icone: React.ReactNode;
  titulo: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        <span className="rounded-md bg-brand-50 p-1.5 text-brand-600">{icone}</span>
        <h2 className="text-sm font-semibold text-slate-900">{titulo}</h2>
        <span className="ml-auto">{extra}</span>
      </header>
      <div className="space-y-4 p-4">{children}</div>
    </section>
  );
}
