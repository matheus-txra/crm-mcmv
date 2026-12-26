// Dados oficiais da empresa (iguais ao cartão CNPJ)
export const EMPRESA = {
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

export const MENSAGEM_WHATS_PADRAO = "Olá! Vim pelo site e quero saber mais sobre imóveis do Minha Casa Minha Vida.";

export function linkWhatsEmpresa(texto = MENSAGEM_WHATS_PADRAO) {
  return `https://wa.me/${EMPRESA.whatsapp}?text=${encodeURIComponent(texto)}`;
}

export const EQUIPE = [
  {
    nome: "Matheus",
    foto: "/site/equipe/matheus.jpg",
    texto: "Conhecimento técnico e foco total no cliente: entende cada detalhe do financiamento para encontrar o melhor caminho para cada família.",
  },
  {
    nome: "Israel",
    foto: "/site/equipe/israel.jpg",
    texto: "12 anos em vendas e liderança no varejo. No mercado imobiliário desde 2022.",
  },
  {
    nome: "Tanise",
    foto: "/site/equipe/tanise.jpg",
    texto: "Experiência administrativa e comercial, cuidando do relacionamento com cada cliente.",
  },
  {
    nome: "Mauricio",
    foto: "/site/equipe/mauricio.jpg",
    texto: "Da contabilidade ao mercado imobiliário, com experiência comercial e conhecimento técnico.",
  },
];

/** Fotos de entregas de chaves (rostos dos clientes desfocados). */
export const FOTOS_ENTREGAS = [
  ...Array.from({ length: 19 }, (_, i) => `/site/entregas/entrega-${String(i + 1).padStart(2, "0")}.jpg`),
  "/site/entregas/equipe.jpg",
];
