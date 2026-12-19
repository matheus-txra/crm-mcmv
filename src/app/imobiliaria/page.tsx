import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  BadgeCheck,
  Building2,
  ClipboardCheck,
  FileText,
  Instagram,
  HandCoins,
  KeyRound,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  UserRound,
} from "lucide-react";

// Dados oficiais da empresa (iguais ao cartão CNPJ)
const EMPRESA = {
  nomeFantasia: "Imobiliária Prospera",
  razaoSocial: "M. TEIXEIRA DA SILVA LTDA",
  cnpj: "67.020.360/0001-26",
  creci: "84435F",
  endereco: "Av. Centenário, 585 — Torre 1, Sala 1001",
  bairroCidade: "Passo das Pedras, Gravataí — RS",
  telefone: "(51) 99912-7779",
  whatsapp: "5551999127779",
  email: "prosperaimobrs@gmail.com",
  instagram: "https://www.instagram.com/prosperaimoveisrs",
  instagramUsuario: "@prosperaimoveisrs",
  cidades: [
    "Porto Alegre",
    "Canoas",
    "Alvorada",
    "Gravataí",
    "Cachoeirinha",
    "Viamão",
    "São Leopoldo",
    "Novo Hamburgo",
    "Sapucaia do Sul",
    "Esteio",
    "Guaíba",
  ],
};

const linkWhats = `https://wa.me/${EMPRESA.whatsapp}?text=${encodeURIComponent(
  "Olá! Vim pelo site e quero saber mais sobre imóveis do Minha Casa Minha Vida."
)}`;
const linkMapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  "Av. Centenário, 585, Passo das Pedras, Gravataí, RS"
)}`;

export const metadata: Metadata = {
  title: { absolute: "Imobiliária Prospera — Minha Casa Minha Vida em Porto Alegre e região" },
  description:
    "Imobiliária especializada no programa Minha Casa Minha Vida em Porto Alegre e região metropolitana. Atendimento do primeiro contato até a entrega das chaves.",
  robots: { index: true, follow: true },
  openGraph: {
    title: "Imobiliária Prospera",
    description: "Sua casa própria pelo Minha Casa Minha Vida, em Porto Alegre e região metropolitana.",
    images: ["/icons/icon-512.png"],
    locale: "pt_BR",
    type: "website",
  },
};

const ETAPAS = [
  { icone: MessageCircle, titulo: "Conversa inicial", texto: "Você fala com a gente pelo WhatsApp e conta o que procura." },
  { icone: ClipboardCheck, titulo: "Análise do perfil", texto: "Vemos sua renda familiar, FGTS e as condições do programa para o seu caso." },
  { icone: FileText, titulo: "Simulação e documentos", texto: "Fazemos a simulação do financiamento e orientamos toda a documentação." },
  { icone: KeyRound, titulo: "Chaves na mão", texto: "Acompanhamos a aprovação, a assinatura do contrato e a entrega do imóvel." },
];

const DIFERENCIAIS = [
  { icone: HandCoins, titulo: "Foco no Minha Casa Minha Vida", texto: "Trabalhamos com imóveis enquadrados no programa, com subsídio e juros reduzidos para quem tem direito." },
  { icone: UserRound, titulo: "Atendimento próximo", texto: "Um corretor acompanha você em cada etapa, explicando tudo de forma simples." },
  { icone: ShieldCheck, titulo: "Segurança e transparência", texto: "Imobiliária registrada no CRECI, com orientação clara sobre valores, prazos e documentos." },
];

export default function SiteInstitucional() {
  return (
    <div className="min-h-dvh bg-white text-slate-800">
      {/* Topo */}
      <header className="bg-brand-700 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Image src="/brand/logo-horizontal-branco.png" alt={EMPRESA.nomeFantasia} width={518} height={152} className="h-auto w-36 sm:w-44" priority />
          <nav className="flex items-center gap-2 text-sm">
            <a href="#contato" className="hidden rounded-lg px-3 py-2 text-brand-100 hover:text-white sm:block">
              Contato
            </a>
            <Link href="/login" className="rounded-lg border border-white/20 px-3 py-2 font-medium text-white hover:bg-white/10">
              Área do corretor
            </Link>
          </nav>
        </div>

        {/* Destaque */}
        <section className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:pb-24 sm:pt-14">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-accent-400">
            <BadgeCheck className="h-4 w-4" /> Minha Casa Minha Vida
          </p>
          <h1 className="max-w-2xl text-3xl font-bold leading-tight text-white sm:text-5xl">
            Sua casa própria em <span className="text-accent-400">Porto Alegre e região</span>
          </h1>
          <p className="mt-4 max-w-xl text-base text-brand-100 sm:text-lg">
            A Imobiliária Prospera ajuda famílias a conquistar o primeiro imóvel pelo Minha Casa Minha Vida, do primeiro
            contato até a entrega das chaves.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={linkWhats} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-xl bg-accent-500 px-6 font-semibold text-white shadow-lg hover:bg-accent-600">
              <MessageCircle className="h-5 w-5" /> Falar no WhatsApp
            </a>
            <a href="#como-funciona" className="inline-flex h-12 items-center rounded-xl border border-white/25 px-6 font-medium text-white hover:bg-white/10">
              Como funciona
            </a>
          </div>
        </section>
      </header>

      {/* Como funciona */}
      <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-16">
        <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">Como funciona</h2>
        <p className="mt-2 max-w-2xl text-slate-600">Um caminho simples para você sair do aluguel.</p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ETAPAS.map((e, i) => (
            <li key={e.titulo} className="rounded-2xl bg-brand-50 p-5 ring-1 ring-brand-100">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">{i + 1}</span>
                <e.icone className="h-5 w-5 text-accent-600" />
              </div>
              <h3 className="font-semibold text-slate-900">{e.titulo}</h3>
              <p className="mt-1 text-sm text-slate-600">{e.texto}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Diferenciais */}
      <section className="bg-slate-50 py-16">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">Por que a Prospera</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {DIFERENCIAIS.map((d) => (
              <div key={d.titulo} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
                <span className="inline-flex rounded-xl bg-accent-50 p-3 text-accent-600">
                  <d.icone className="h-6 w-6" />
                </span>
                <h3 className="mt-4 font-semibold text-slate-900">{d.titulo}</h3>
                <p className="mt-1 text-sm text-slate-600">{d.texto}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Cidades */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">Onde atendemos</h2>
        <p className="mt-2 text-slate-600">Porto Alegre e região metropolitana.</p>
        <ul className="mt-6 flex flex-wrap gap-2">
          {EMPRESA.cidades.map((c) => (
            <li key={c} className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-brand-100">
              <MapPin className="h-4 w-4 text-accent-600" /> {c}
            </li>
          ))}
        </ul>
      </section>

      {/* Contato */}
      <section id="contato" className="scroll-mt-6 bg-brand-700 py-16 text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold sm:text-3xl">Fale com a gente</h2>
            <p className="mt-2 text-brand-100">Atendimento pelo WhatsApp, por e-mail ou no nosso escritório.</p>
            <a href={linkWhats} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-accent-500 px-6 font-semibold text-white hover:bg-accent-600">
              <MessageCircle className="h-5 w-5" /> Chamar no WhatsApp
            </a>
          </div>
          <ul className="space-y-4 text-sm">
            <li className="flex gap-3">
              <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-accent-400" />
              <a href={linkMapa} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {EMPRESA.endereco}
                <br />
                {EMPRESA.bairroCidade}
              </a>
            </li>
            <li className="flex gap-3">
              <Phone className="h-5 w-5 shrink-0 text-accent-400" />
              <a href={`tel:+${EMPRESA.whatsapp}`} className="hover:underline">
                {EMPRESA.telefone}
              </a>
            </li>
            <li className="flex gap-3">
              <Mail className="h-5 w-5 shrink-0 text-accent-400" />
              <a href={`mailto:${EMPRESA.email}`} className="hover:underline">
                {EMPRESA.email}
              </a>
            </li>
            <li className="flex gap-3">
              <Instagram className="h-5 w-5 shrink-0 text-accent-400" />
              <a href={EMPRESA.instagram} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {EMPRESA.instagramUsuario}
              </a>
            </li>
            <li className="flex gap-3">
              <Building2 className="h-5 w-5 shrink-0 text-accent-400" />
              <span>
                {EMPRESA.razaoSocial}
                <br />
                CNPJ {EMPRESA.cnpj} · CRECI {EMPRESA.creci}
              </span>
            </li>
          </ul>
        </div>
      </section>

      {/* Rodapé */}
      <footer className="bg-brand-900 px-5 py-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] text-xs text-brand-200">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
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
    </div>
  );
}
