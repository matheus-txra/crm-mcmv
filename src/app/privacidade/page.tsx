import type { Metadata } from "next";
import Image from "next/image";
import { BotaoWhatsappFlutuante } from "@/components/site/botao-whatsapp";

export const metadata: Metadata = {
  title: "Política de Privacidade",
  robots: { index: true, follow: true },
};

const EMPRESA = "Imobiliária Prospera";
const CONTATO = process.env.NEXT_PUBLIC_CONTATO_EMAIL || "prosperaimobrs@gmail.com";

export default function PrivacidadePage() {
  return (
    <main className="min-h-dvh bg-white">
      <header className="bg-brand-700 px-5 py-6">
        <div className="mx-auto max-w-3xl">
          <Image src="/brand/logo-horizontal-branco.png" alt={EMPRESA} width={518} height={152} className="h-auto w-44" priority />
        </div>
      </header>

      <article className="mx-auto max-w-3xl space-y-5 px-5 py-10 text-[15px] leading-relaxed text-slate-700">
        <h1 className="text-2xl font-semibold text-slate-900">Política de Privacidade</h1>
        <p className="text-sm text-slate-500">Última atualização: dezembro de 2026</p>

        <p>
          Esta política explica como a {EMPRESA} trata os dados pessoais de quem demonstra interesse em imóveis por meio
          dos nossos anúncios, formulários e canais de atendimento, em conformidade com a Lei Geral de Proteção de Dados
          (Lei nº 13.709/2018 — LGPD).
        </p>

        <h2 className="pt-2 text-lg font-semibold text-slate-900">1. Quais dados coletamos</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Dados de contato: nome, telefone/WhatsApp, e-mail e cidade.</li>
          <li>
            Informações para análise de enquadramento em programas habitacionais, como o Minha Casa Minha Vida: renda
            familiar aproximada, existência de saldo de FGTS ou valor de entrada, existência de restrição no CPF e se já
            possui imóvel.
          </li>
          <li>Mensagens trocadas conosco pelo WhatsApp.</li>
          <li>Dados técnicos do anúncio de origem (campanha e formulário), fornecidos pela Meta.</li>
        </ul>
        <p>Não solicitamos senhas, dados bancários ou cópias de documentos por meio do atendimento automatizado.</p>

        <h2 className="pt-2 text-lg font-semibold text-slate-900">2. Para que usamos</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Entrar em contato e responder ao seu interesse em imóveis.</li>
          <li>Fazer uma triagem inicial para indicar imóveis e condições compatíveis com o seu perfil.</li>
          <li>Encaminhar o seu atendimento a um corretor da nossa equipe.</li>
          <li>Organizar o histórico do atendimento e melhorar nossos serviços.</li>
        </ul>
        <p>
          A base legal é o seu consentimento ao enviar o formulário ou iniciar a conversa, e o procedimento preliminar
          relacionado a um possível contrato, a seu pedido.
        </p>

        <h2 className="pt-2 text-lg font-semibold text-slate-900">3. Atendimento automatizado</h2>
        <p>
          A primeira etapa do atendimento pelo WhatsApp pode ser feita por um assistente virtual com inteligência
          artificial, que faz perguntas simples para agilizar o contato do corretor. O assistente não aprova crédito nem
          toma decisões sobre financiamento. Você pode pedir a qualquer momento para falar com uma pessoa.
        </p>

        <h2 className="pt-2 text-lg font-semibold text-slate-900">4. Com quem compartilhamos</h2>
        <p>
          Seus dados são acessados apenas pela equipe da {EMPRESA} e por fornecedores que nos ajudam a operar o
          atendimento (hospedagem, banco de dados, mensageria e inteligência artificial), sempre para as finalidades acima.
          Para simulação e contratação de financiamento, os dados só são enviados ao banco ou à Caixa Econômica Federal
          com a sua autorização. Não vendemos dados pessoais.
        </p>

        <h2 className="pt-2 text-lg font-semibold text-slate-900">5. Por quanto tempo guardamos</h2>
        <p>
          Mantemos os dados enquanto houver relacionamento comercial ou interesse no atendimento, e pelo prazo necessário
          para cumprir obrigações legais. Depois disso, eles são excluídos ou anonimizados.
        </p>

        <h2 className="pt-2 text-lg font-semibold text-slate-900">6. Seus direitos</h2>
        <p>
          Você pode, a qualquer momento, pedir confirmação do tratamento, acesso, correção, exclusão dos seus dados ou
          revogar o consentimento para contato.{" "}
          {CONTATO ? (
            <>
              Basta escrever para{" "}
              <a href={`mailto:${CONTATO}`} className="font-medium text-brand-600 underline">
                {CONTATO}
              </a>
              .
            </>
          ) : (
            "Basta solicitar pelos nossos canais de atendimento, inclusive respondendo à conversa no WhatsApp."
          )}
        </p>

        <h2 className="pt-2 text-lg font-semibold text-slate-900">7. Segurança</h2>
        <p>
          Adotamos medidas técnicas e administrativas para proteger os dados, como acesso restrito por usuário e senha,
          controle de permissões por corretor e conexões criptografadas.
        </p>

        <h2 className="pt-2 text-lg font-semibold text-slate-900">8. Controlador dos dados</h2>
        <p>
          M. TEIXEIRA DA SILVA LTDA (Imobiliária Prospera), CNPJ 67.020.360/0001-26, CRECI 84435F. Av. Centenário, 585 —
          Torre 1, Sala 1001, Passo das Pedras, Gravataí — RS. Contato:{" "}
          <a href="mailto:prosperaimobrs@gmail.com" className="font-medium text-brand-600 underline">
            prosperaimobrs@gmail.com
          </a>
          .
        </p>

        <p className="pt-6 text-sm text-slate-500">
          {EMPRESA} · Porto Alegre e região metropolitana — RS ·{" "}
          <a href="/imobiliaria" className="underline">
            Site
          </a>
        </p>
      </article>
      <BotaoWhatsappFlutuante />
    </main>
  );
}
