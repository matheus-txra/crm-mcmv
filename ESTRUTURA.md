# CRM MCMV — estrutura do projeto

Legenda: projeto completo (**[P1]** a **[P4]**). Guia de publicação e integrações: `GUIA-DEPLOY.md`.

```
crm-mcmv/
├── .env.example                         [P1] modelo das variáveis de ambiente
├── .gitignore                           [P1]
├── ESTRUTURA.md                         [P1] este arquivo
├── GUIA-DEPLOY.md                       **[P4]** publicação na Vercel e integrações
├── next.config.ts                       [P1]
├── package.json                         [P1]
├── postcss.config.mjs                   [P1] Tailwind CSS v4
├── tsconfig.json                        [P1]
├── vercel.json                          [P1] agenda do cron da roleta
│
├── public/
│   ├── manifest.json                    [P1] PWA (instalar no celular)
│   ├── brand/                           **[P3]** logos da Prospera (branca e verde)
│   └── icons/
│       ├── apple-touch-icon.png         [P1] ícone do iPhone
│       ├── icon-192.png                 [P1]
│       ├── icon-512.png                 [P1]
│       └── icon-maskable-512.png        [P1] ícone adaptável do Android
│
├── supabase/
│   └── schema.sql                       [P1] tabelas, funções, roleta, RLS e realtime
│
└── src/
    ├── middleware.ts                    **[P2]** protege as telas (exige login)
    ├── types/
    │   └── database.ts                  **[P2]** tipos TypeScript das tabelas
    ├── lib/
    │   ├── supabase/
    │   │   ├── client.ts                **[P2]** cliente do navegador
    │   │   ├── server.ts                **[P2]** cliente das páginas (com cookie de login)
    │   │   ├── admin.ts                 **[P2]** cliente service role (webhooks e cron)
    │   │   └── middleware.ts            **[P2]** renovação da sessão
    │   ├── whatsapp.ts                  **[P2]** envio de mensagens (Evolution / Uazapi / Z-API)
    │   ├── claude.ts                    **[P2]** triagem MCMV com o Claude
    │   ├── meta.ts                      **[P2]** leitura do lead na Graph API
    │   ├── roleta.ts                    **[P2]** distribuição e notificações
    │   └── utils.ts                     **[P2]** telefone, moeda, datas, labels das etapas
    │
    ├── app/
    │   ├── layout.tsx                   **[P3]** metadados do PWA, fonte, tema
    │   ├── globals.css                  **[P3]**
    │   ├── login/page.tsx               **[P3]**
    │   ├── (app)/
    │   │   ├── layout.tsx               **[P3]** menu lateral (desktop) e barra inferior (celular)
    │   │   ├── page.tsx                 **[P3]** dashboard
    │   │   ├── funil/page.tsx           **[P3]** kanban
    │   │   ├── leads/page.tsx           **[P4]** lista com filtros
    │   │   ├── leads/[id]/page.tsx      **[P4]** detalhes, conversa e notas
    │   │   └── configuracoes/page.tsx   **[P4]** roleta e IA (só gestor)
    │   ├── actions/                     **[P3]**/**[P4]** server actions (assumir, mover etapa, notas, config)
    │   └── api/
    │       ├── webhooks/meta/route.ts       **[P2]**
    │       ├── webhooks/whatsapp/route.ts   **[P2]**
    │       └── cron/verificar-roleta/route.ts **[P2]**
    │
    └── components/
        ├── nav.tsx                      **[P3]** menus (lateral e barra inferior)
        ├── config/config-components.tsx **[P4]** IA, roleta, corretores, empreendimentos
        ├── lead/lead-components.tsx     **[P4]** ações, conversa, dados MCMV e notas
        └── kanban/kanban-board.tsx      **[P3]** quadro do funil em tempo real
```

## O que o banco já faz sozinho (Parte 1)

- **Roleta sem duplicidade:** `atribuir_lead_roleta()` trava a configuração durante o sorteio, então dois leads chegando no mesmo segundo nunca caem no mesmo corretor por engano. Pula corretores pausados ou inativos e volta ao início da fila.
- **Repasse:** `leads_aceite_vencido()` lista quem estourou o prazo; o cron (Parte 2) chama a roleta de novo com `p_tipo = 'repasse'`, excluindo o corretor atual. Há um teto de repasses (`max_repasses`) para um lead não ficar girando para sempre.
- **Assumir Lead:** `assumir_lead()` desliga a IA, marca aceito, grava se foi dentro do prazo e move o card para "Em Atendimento".
- **Segurança (RLS):** corretor só enxerga e edita os próprios leads, e não consegue trocar o dono do lead nem mexer no prazo pela API. Gestor vê tudo.
- **Auditoria:** toda atribuição, repasse, aceite e mudança de etapa fica em `lead_historico`.
- **Duplicidade:** telefone é único (normalizado com 55 + DDD).
- **Tempo real:** `leads` e `lead_mensagens` publicadas no Realtime, para o funil e a conversa atualizarem sem recarregar.
