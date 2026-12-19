# Guia de publicação e integrações — CRM Prospera

Ordem recomendada: **Supabase → Vercel → corretores → agendador → WhatsApp → IA → Meta**.
Cada etapa funciona sozinha: o CRM já pode ser usado antes de ligar as integrações.

---

## 1. Supabase (banco e login)

1. Crie o projeto em supabase.com (região São Paulo).
2. **SQL Editor > New query**: cole todo o `supabase/schema.sql` e clique em **Run**.
3. **Authentication > Users > Add user**: crie o seu usuário (marque *Auto Confirm User*).
4. No SQL Editor, defina você como gestor (troque e-mail e telefone):

```sql
insert into public.profiles (id, nome, email, role, ativo, telefone_whatsapp)
select id, 'Seu Nome', email, 'admin', true, '5551999999999'
from auth.users where lower(email) = 'seu@email.com'
on conflict (id) do update set role = 'admin', ativo = true,
  nome = excluded.nome, telefone_whatsapp = excluded.telefone_whatsapp;
```

> Os corretores você cadastra depois, pelo próprio CRM, em **Configurações > Adicionar corretor**.

---

## 2. Vercel (publicação)

1. vercel.com > **Add New > Project** > importe o repositório do GitHub.
2. Em **Environment Variables**, cadastre as variáveis do `.env.example`. Mínimo para o CRM abrir:

| Variável | Onde pegar |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > botão **Connect** ou Project Settings > Data API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase > Project Settings > API Keys > *Publishable key* |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase > Project Settings > API Keys > *Secret key* (nunca compartilhe) |
| `NEXT_PUBLIC_APP_URL` | o endereço do CRM na Vercel, sem barra no final |
| `NEXT_PUBLIC_APP_NAME` | `CRM Prospera` |
| `CRON_SECRET` | um texto longo inventado |
| `ADMIN_WHATSAPP` | seu WhatsApp com 55 + DDD, só números |
| `MCMV_LIMITES_FAIXAS` | teto de renda das faixas 1,2,3,4 (confirme com a Caixa) |

3. Clique em **Deploy**.
4. Sempre que mudar uma variável: **Deployments > ⋯ > Redeploy**.

**Plano gratuito:** o `vercel.json` roda o cron só 1 vez por dia. Use o agendador externo (item 3).
**Plano Pro:** troque o `schedule` do `vercel.json` para `"* * * * *"` e dispense o agendador externo.

---

## 3. Repasse automático da roleta (plano gratuito)

1. Crie uma conta grátis em **cron-job.org**.
2. **Create cronjob**:
   - URL: `https://SEU-CRM.vercel.app/api/cron/verificar-roleta?secret=SEU_CRON_SECRET`
   - Execution schedule: **Every 1 minute**
3. Salve. Em *History* deve aparecer resposta `200` com `"ok": true`.

O endereço pronto para copiar aparece em **Configurações > Endereços para as integrações**.

---

## 4. WhatsApp (Evolution API, Uazapi ou Z-API)

1. Contrate/instale o provedor e crie uma instância. Leia o QR Code com o celular do **número da IA**
   (use um número separado do comercial principal: APIs não oficiais podem ser bloqueadas pela Meta).
2. Na Vercel, cadastre:
   - `WHATSAPP_PROVIDER` = `evolution`, `uazapi` ou `zapi`
   - `WHATSAPP_API_URL`, `WHATSAPP_API_KEY`, `WHATSAPP_INSTANCE_NAME`
   - `WHATSAPP_WEBHOOK_SECRET` = um texto inventado
3. No painel do provedor, configure o **webhook de mensagens recebidas** com:
   `https://SEU-CRM.vercel.app/api/webhooks/whatsapp?secret=SEU_WHATSAPP_WEBHOOK_SECRET`
   - Evolution: evento `MESSAGES_UPSERT`, *Webhook by events* desligado.
   - Z-API: campo *Ao receber*.
   - Uazapi: evento `messages`, excluindo mensagens enviadas pela API.
4. Redeploy. Teste mandando "oi" de um celular que não seja da equipe para o número da IA:
   o lead aparece no funil e a IA responde em ~10 segundos.

---

## 5. IA (Claude)

1. console.anthropic.com > **API Keys** > crie uma chave e adicione créditos.
2. Na Vercel: `ANTHROPIC_API_KEY` e, se quiser trocar o modelo, `ANTHROPIC_MODEL`.
3. Redeploy. Ligue/desligue a IA a qualquer momento em **Configurações**.

---

## 6. Meta Lead Ads

1. developers.facebook.com > **Meus apps > Criar app** (tipo *Empresa*), ligado ao seu Business Manager.
2. Adicione o produto **Webhooks** > objeto **Page** > **Subscribe to this object**:
   - Callback URL: `https://SEU-CRM.vercel.app/api/webhooks/meta`
   - Verify token: o mesmo texto de `META_VERIFY_TOKEN`
   - Marque o campo **leadgen**.
3. Gere um **token de acesso da Página** de longa duração com as permissões
   `leads_retrieval`, `pages_manage_metadata`, `pages_show_list`, `pages_read_engagement`
   (Graph API Explorer ou um *System User* no Business Manager, que não expira).
4. Inscreva a página no app (Graph API Explorer):
   `POST /{page-id}/subscribed_apps?subscribed_fields=leadgen`
5. Na Vercel: `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN`, `META_APP_SECRET` (App Settings > Basic).
6. Em **Business Manager > Integrações > Acesso a leads**, libere o app para a página.
7. Teste em **developers.facebook.com/tools/lead-ads-testing**: crie um lead de teste e veja
   ele chegar no funil, o corretor ser avisado e a IA chamar no WhatsApp.

Dica: para cada formulário, copie o **ID do formulário** e cadastre no empreendimento certo em
**Configurações > Empreendimentos**. Assim o lead já chega com o empreendimento preenchido.

---

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| "Seu acesso está desativado" ao entrar | perfil sem `ativo = true` ou permissões da API (rode o bloco 9.0 do schema) |
| Lead não chega da Meta | página não inscrita em `subscribed_apps`, token sem `leads_retrieval` ou app não liberado em *Acesso a leads* |
| IA não responde | IA desligada em Configurações, `ANTHROPIC_API_KEY` sem crédito ou webhook do WhatsApp com `secret` errado |
| Corretor não recebe aviso | WhatsApp do corretor vazio ou errado em Configurações |
| Lead nunca é repassado | agendador externo não configurado (plano gratuito) |
