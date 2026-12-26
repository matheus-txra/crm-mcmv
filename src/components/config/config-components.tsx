"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Globe,
  ImagePlus,
  KeyRound,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Power,
  Star,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  alternarEmpreendimento,
  alternarIAGlobal,
  atualizarCorretor,
  criarCorretor,
  definirCapaEmpreendimento,
  enviarFotoEmpreendimento,
  moverNaFila,
  removerFotoEmpreendimento,
  redefinirSenha,
  salvarConfiguracoes,
  salvarEmpreendimento,
  type EstadoForm,
} from "@/app/actions/config";
import { gerarChavesNotificacao } from "@/app/actions/notificacoes";
import { cn, formatarMoeda, formatarTelefone } from "@/lib/utils";
import type { Configuracoes, Empreendimento, Profile } from "@/types/database";

const inicial: EstadoForm = { ok: false, msg: null };

const inputCls =
  "h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";
const botaoPrimario =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60";
const botaoSecundario =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60";

function Mensagem({ estado }: { estado: EstadoForm }) {
  if (!estado.msg) return null;
  return (
    <p className={cn("rounded-lg px-3 py-2 text-sm", estado.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>
      {estado.msg}
    </p>
  );
}

// ---------------------------------------------------------------------
// IA
// ---------------------------------------------------------------------

export function ToggleIAGlobal({ ligada }: { ligada: boolean }) {
  const [pendente, iniciar] = useTransition();
  return (
    <div
      className={cn(
        "flex items-center gap-4 rounded-xl p-4 ring-1",
        ligada ? "bg-emerald-50 ring-emerald-200" : "bg-red-50 ring-red-200"
      )}
    >
      <div className="flex-1">
        <p className={cn("font-semibold", ligada ? "text-emerald-800" : "text-red-800")}>
          IA de triagem {ligada ? "ligada" : "desligada"}
        </p>
        <p className="text-sm text-slate-600">
          {ligada
            ? "A IA manda a primeira mensagem e faz a triagem dos leads novos no WhatsApp."
            : "Os leads continuam chegando e sendo distribuídos, mas a IA não manda nem responde mensagens."}
        </p>
      </div>
      <button
        onClick={() => iniciar(() => alternarIAGlobal(!ligada))}
        disabled={pendente}
        role="switch"
        aria-checked={ligada}
        aria-label="Ligar ou desligar a IA"
        className={cn(
          "relative h-8 w-14 shrink-0 rounded-full transition",
          ligada ? "bg-emerald-600" : "bg-slate-300",
          pendente && "opacity-60"
        )}
      >
        <span
          className={cn(
            "absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all",
            ligada ? "left-7" : "left-1"
          )}
        />
      </button>
    </div>
  );
}

export function FormConfiguracoes({ config }: { config: Configuracoes }) {
  const [estado, acao, enviando] = useActionState(salvarConfiguracoes, inicial);
  return (
    <form action={acao} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Tempo para o corretor assumir (min)</span>
          <input name="tempo_limite_aceite_min" type="number" min={1} max={240} defaultValue={config.tempo_limite_aceite_min} className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Máximo de repasses por lead</span>
          <input name="max_repasses" type="number" min={0} max={50} defaultValue={config.max_repasses} className={inputCls} />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Primeira mensagem da IA</span>
        <textarea
          name="mensagem_inicial_ia"
          rows={4}
          defaultValue={config.mensagem_inicial_ia}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <span className="text-xs text-slate-500">Use {"{nome}"} para colocar o primeiro nome do cliente.</span>
      </label>
      <Mensagem estado={estado} />
      <button type="submit" disabled={enviando} className={botaoPrimario}>
        {enviando && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------
// Corretores
// ---------------------------------------------------------------------

export function ListaCorretores({ corretores }: { corretores: Profile[] }) {
  if (corretores.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
        Nenhum corretor cadastrado. Use o formulário abaixo.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
      {corretores.map((c, i) => (
        <LinhaCorretor key={c.id} corretor={c} posicao={i + 1} primeiro={i === 0} ultimo={i === corretores.length - 1} />
      ))}
    </ul>
  );
}

function LinhaCorretor({
  corretor: c,
  posicao,
  primeiro,
  ultimo,
}: {
  corretor: Profile;
  posicao: number;
  primeiro: boolean;
  ultimo: boolean;
}) {
  const [pendente, iniciar] = useTransition();
  const [editando, setEditando] = useState(false);
  const [senhaAberta, setSenhaAberta] = useState(false);
  const [nome, setNome] = useState(c.nome);
  const [telefone, setTelefone] = useState(c.telefone_whatsapp ?? "");

  const status = !c.ativo ? "Desativado" : c.pausado_roleta ? "Pausado" : "Recebendo leads";
  const corStatus = !c.ativo ? "bg-slate-100 text-slate-500" : c.pausado_roleta ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700";

  return (
    <li className={cn("p-3", pendente && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-xs font-semibold text-white">
          {posicao}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-slate-900">{c.nome}</p>
          <p className="text-xs text-slate-500">
            {c.email} · {formatarTelefone(c.telefone_whatsapp)}
          </p>
        </div>
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", corStatus)}>{status}</span>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5 pl-10">
        <button className={botaoSecundario} disabled={primeiro || pendente} onClick={() => iniciar(() => moverNaFila(c.id, "subir"))} aria-label="Subir na fila">
          <ArrowUp className="h-4 w-4" />
        </button>
        <button className={botaoSecundario} disabled={ultimo || pendente} onClick={() => iniciar(() => moverNaFila(c.id, "descer"))} aria-label="Descer na fila">
          <ArrowDown className="h-4 w-4" />
        </button>
        {c.ativo && (
          <button
            className={botaoSecundario}
            disabled={pendente}
            onClick={() => iniciar(() => atualizarCorretor(c.id, { pausado_roleta: !c.pausado_roleta }))}
          >
            {c.pausado_roleta ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            {c.pausado_roleta ? "Voltar à roleta" : "Pausar"}
          </button>
        )}
        <button className={botaoSecundario} onClick={() => setEditando((v) => !v)}>
          <Pencil className="h-4 w-4" /> Editar
        </button>
        <button className={botaoSecundario} onClick={() => setSenhaAberta((v) => !v)}>
          <KeyRound className="h-4 w-4" /> Senha
        </button>
        <button
          className={cn(botaoSecundario, c.ativo && "text-red-600")}
          disabled={pendente}
          onClick={() => {
            if (c.ativo && !window.confirm(`Desativar ${c.nome}? Ele não vai mais conseguir entrar no CRM.`)) return;
            iniciar(() => atualizarCorretor(c.id, { ativo: !c.ativo }));
          }}
        >
          <Power className="h-4 w-4" /> {c.ativo ? "Desativar" : "Reativar"}
        </button>
      </div>

      {editando && (
        <div className="mt-3 grid gap-2 pl-10 sm:grid-cols-[1fr_1fr_auto]">
          <input value={nome} onChange={(e) => setNome(e.target.value)} className={inputCls} placeholder="Nome" />
          <input value={telefone} onChange={(e) => setTelefone(e.target.value)} className={inputCls} placeholder="WhatsApp" inputMode="tel" />
          <button
            className={botaoPrimario}
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                await atualizarCorretor(c.id, { nome, telefone_whatsapp: telefone });
                setEditando(false);
              })
            }
          >
            <Check className="h-4 w-4" /> Salvar
          </button>
        </div>
      )}

      {senhaAberta && <FormSenha id={c.id} />}
    </li>
  );
}

function FormSenha({ id }: { id: string }) {
  const [estado, acao, enviando] = useActionState(redefinirSenha, inicial);
  return (
    <form action={acao} className="mt-3 space-y-2 pl-10">
      <input type="hidden" name="id" value={id} />
      <div className="flex gap-2">
        <input name="senha" type="text" minLength={8} placeholder="Nova senha (mín. 8)" className={inputCls} autoComplete="off" />
        <button className={botaoPrimario} disabled={enviando}>
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Trocar"}
        </button>
      </div>
      <Mensagem estado={estado} />
    </form>
  );
}

export function FormNovoCorretor() {
  const [estado, acao, enviando] = useActionState(criarCorretor, inicial);
  const [aberto, setAberto] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (estado.ok) form.current?.reset();
  }, [estado]);

  if (!aberto) {
    return (
      <button className={botaoSecundario} onClick={() => setAberto(true)}>
        <UserPlus className="h-4 w-4" /> Adicionar corretor
      </button>
    );
  }

  return (
    <form ref={form} action={acao} className="space-y-3 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <p className="text-sm font-semibold text-slate-900">Novo corretor</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="nome" placeholder="Nome" className={inputCls} required />
        <input name="telefone" placeholder="WhatsApp (51) 99999-9999" className={inputCls} inputMode="tel" required />
        <input name="email" type="email" placeholder="E-mail" className={inputCls} required />
        <input name="senha" type="text" minLength={8} placeholder="Senha inicial (mín. 8)" className={inputCls} autoComplete="off" required />
      </div>
      <Mensagem estado={estado} />
      <div className="flex gap-2">
        <button type="submit" disabled={enviando} className={botaoPrimario}>
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Cadastrar
        </button>
        <button type="button" className={botaoSecundario} onClick={() => setAberto(false)}>
          Fechar
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------
// Empreendimentos
// ---------------------------------------------------------------------

export function ListaEmpreendimentos({ empreendimentos }: { empreendimentos: Empreendimento[] }) {
  const [editando, setEditando] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  if (empreendimentos.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
        Nenhum empreendimento cadastrado.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
      {empreendimentos.map((e) => (
        <li key={e.id} className={cn("p-3", !e.ativo && "opacity-60")}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 font-medium text-slate-900">
                {e.nome}
                {e.mostrar_no_site && e.ativo && (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    <Globe className="h-3 w-3" /> No site
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-500">
                {[e.bairro, e.cidade].filter(Boolean).join(", ")}
                {e.valor_min || e.valor_max ? ` · ${formatarMoeda(e.valor_min)} a ${formatarMoeda(e.valor_max)}` : ""}
                {e.faixas_mcmv.length ? ` · Faixa ${e.faixas_mcmv.join(", ")}` : ""}
                {e.meta_form_ids.length ? ` · ${e.meta_form_ids.length} formulário(s)` : ""}
              </p>
            </div>
            <button className={botaoSecundario} onClick={() => setEditando(editando === e.id ? null : e.id)}>
              <Pencil className="h-4 w-4" />
            </button>
            <button className={botaoSecundario} disabled={pendente} onClick={() => iniciar(() => alternarEmpreendimento(e.id, !e.ativo))}>
              {e.ativo ? "Desativar" : "Ativar"}
            </button>
          </div>
          {editando === e.id && (
            <>
              <FormEmpreendimento empreendimento={e} aoSalvar={() => setEditando(null)} />
              <FotosEmpreendimento id={e.id} fotos={e.fotos} />
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function FormEmpreendimento({
  empreendimento: e,
  aoSalvar,
}: {
  empreendimento?: Empreendimento;
  aoSalvar?: () => void;
}) {
  const [estado, acao, enviando] = useActionState(salvarEmpreendimento, inicial);
  const [aberto, setAberto] = useState(!!e);
  const form = useRef<HTMLFormElement>(null);
  const tratado = useRef<EstadoForm | null>(null);

  useEffect(() => {
    if (estado.ok && tratado.current !== estado) {
      tratado.current = estado;
      if (!e) form.current?.reset();
      aoSalvar?.();
    }
  }, [estado, e, aoSalvar]);

  if (!aberto) {
    return (
      <button className={botaoSecundario} onClick={() => setAberto(true)}>
        <Plus className="h-4 w-4" /> Adicionar empreendimento
      </button>
    );
  }

  return (
    <form ref={form} action={acao} className="mt-3 space-y-3 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      {e && <input type="hidden" name="id" value={e.id} />}
      {!e && <p className="text-sm font-semibold text-slate-900">Novo empreendimento</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <input name="nome" placeholder="Nome do empreendimento" defaultValue={e?.nome} className={inputCls} required />
        <input name="cidade" placeholder="Cidade" defaultValue={e?.cidade} className={inputCls} required />
        <input name="bairro" placeholder="Bairro" defaultValue={e?.bairro ?? ""} className={inputCls} />
        <input name="construtora" placeholder="Construtora" defaultValue={e?.construtora ?? ""} className={inputCls} />
        <input name="valor_min" placeholder="Valor a partir de (R$)" defaultValue={e?.valor_min ?? ""} className={inputCls} inputMode="numeric" />
        <input name="valor_max" placeholder="Valor máximo (R$)" defaultValue={e?.valor_max ?? ""} className={inputCls} inputMode="numeric" />
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700">Faixas atendidas</legend>
        <div className="flex gap-3">
          {[1, 2, 3, 4].map((f) => (
            <label key={f} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name="faixas" value={f} defaultChecked={e?.faixas_mcmv.includes(f)} className="h-4 w-4 accent-brand-700" />
              Faixa {f}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-3 rounded-lg bg-white p-3 ring-1 ring-slate-200">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
          <input type="checkbox" name="mostrar_no_site" defaultChecked={e?.mostrar_no_site} className="h-4 w-4 accent-brand-700" />
          <Globe className="h-4 w-4 text-brand-600" /> Mostrar no site
        </label>
        <input name="quartos" placeholder="Quartos (ex.: 2 dormitórios)" defaultValue={e?.quartos ?? ""} className={inputCls} />
        <textarea
          name="descricao"
          rows={2}
          maxLength={600}
          placeholder="Descrição curta para o site"
          defaultValue={e?.descricao ?? ""}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
        />
        <textarea
          name="destaques"
          rows={3}
          placeholder={"Destaques (um por linha)\nEx.: Piscina\nSalão de festas"}
          defaultValue={e?.destaques.join("\n") ?? ""}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
        />
        {!e && <p className="text-xs text-slate-500">Depois de salvar, clique no lápis do empreendimento para adicionar as fotos.</p>}
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">IDs dos formulários da Meta (opcional)</span>
        <input name="meta_form_ids" placeholder="Separe por vírgula" defaultValue={e?.meta_form_ids.join(", ")} className={inputCls} />
      </label>
      <Mensagem estado={estado} />
      <div className="flex gap-2">
        <button type="submit" disabled={enviando} className={botaoPrimario}>
          {enviando && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
        </button>
        {!e && (
          <button type="button" className={botaoSecundario} onClick={() => setAberto(false)}>
            Fechar
          </button>
        )}
      </div>
    </form>
  );
}

/** Reduz a foto no navegador (lado maior 1600 px, JPEG) antes de enviar. */
async function reduzirFoto(arquivo: File): Promise<Blob> {
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Falha ao reduzir a foto."))), "image/jpeg", 0.82));
}

export function FotosEmpreendimento({ id, fotos }: { id: string; fotos: string[] }) {
  const [enviando, setEnviando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  async function enviar(lista: FileList | null) {
    if (!lista?.length) return;
    setErro(null);
    const arquivos = Array.from(lista);
    for (let i = 0; i < arquivos.length; i++) {
      setEnviando(`Enviando ${i + 1} de ${arquivos.length}…`);
      try {
        const blob = await reduzirFoto(arquivos[i]);
        const fd = new FormData();
        fd.append("foto", new File([blob], "foto.jpg", { type: "image/jpeg" }));
        const r = await enviarFotoEmpreendimento(id, fd);
        if (!r.ok) {
          setErro(r.erro ?? "Erro ao enviar.");
          break;
        }
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Erro ao enviar.");
        break;
      }
    }
    setEnviando(null);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">Fotos para o site</p>
        <label className={cn(botaoSecundario, "cursor-pointer", enviando && "pointer-events-none opacity-60")}>
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          {enviando ?? "Adicionar fotos"}
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(ev) => enviar(ev.target.files)} />
        </label>
      </div>
      {fotos.length === 0 ? (
        <p className="text-xs text-slate-500">Nenhuma foto ainda. A primeira foto vira a capa no site.</p>
      ) : (
        <ul className={cn("grid grid-cols-3 gap-2 sm:grid-cols-4", pendente && "opacity-60")}>
          {fotos.map((url, i) => (
            <li key={url} className="group relative overflow-hidden rounded-lg ring-1 ring-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="aspect-[4/3] w-full object-cover" />
              {i === 0 && <span className="absolute left-1 top-1 rounded bg-brand-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">Capa</span>}
              <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-gradient-to-t from-black/60 p-1">
                {i > 0 && (
                  <button
                    title="Usar como capa"
                    onClick={() => iniciar(async () => void (await definirCapaEmpreendimento(id, url)))}
                    className="rounded bg-white/90 p-1 text-slate-700 hover:bg-white"
                  >
                    <Star className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  title="Remover foto"
                  onClick={() => {
                    if (window.confirm("Remover esta foto?")) iniciar(async () => void (await removerFotoEmpreendimento(id, url)));
                  }}
                  className="rounded bg-white/90 p-1 text-red-600 hover:bg-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------
// Integrações
// ---------------------------------------------------------------------

export function CopiarTexto({ rotulo, valor, ajuda }: { rotulo: string; valor: string; ajuda?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div>
      <p className="mb-1 font-medium text-slate-700">{rotulo}</p>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">{valor}</code>
        <button
          className={botaoSecundario}
          onClick={async () => {
            await navigator.clipboard.writeText(valor);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
          }}
        >
          {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
      {ajuda && <p className="mt-1 text-xs text-slate-500">{ajuda}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------
// Notificações (chaves VAPID)
// ---------------------------------------------------------------------

export function ConfigNotificacoes({
  configurado,
  erro,
  aparelhos,
}: {
  configurado: boolean;
  erro?: string | null;
  aparelhos: { nome: string; total: number }[];
}) {
  const [chaves, setChaves] = useState<{ publica: string; privada: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  const [refazer, setRefazer] = useState(false);

  return (
    <div className="space-y-4 text-sm">
      {configurado && !refazer ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">
          <span className="flex-1">Notificações configuradas. Cada pessoa ativa no próprio aparelho, pelo aviso no Dashboard.</span>
          <button className="text-xs underline" onClick={() => setRefazer(true)}>
            Gerar chaves novas
          </button>
        </div>
      ) : (
        <div className="space-y-3 rounded-lg bg-accent-50 p-3 ring-1 ring-accent-200">
          {erro && !refazer && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{erro}</p>}
          {refazer && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
              Atenção: depois de trocar as chaves, todos precisam desativar e ativar as notificações de novo no celular.
            </p>
          )}
          <p className="text-slate-700">
            Para ligar as notificações, gere as chaves abaixo (uma única vez) e cadastre as duas na Vercel, em Settings &gt;
            Environment Variables. Depois faça um Redeploy.
          </p>
          {!chaves ? (
            <button
              className={botaoPrimario}
              disabled={pendente}
              onClick={() =>
                iniciar(async () => {
                  const r = await gerarChavesNotificacao();
                  if (r.ok) setChaves({ publica: r.publica, privada: r.privada });
                })
              }
            >
              {pendente && <Loader2 className="h-4 w-4 animate-spin" />} Gerar chaves
            </button>
          ) : (
            <div className="space-y-3">
              <CopiarTexto rotulo="NEXT_PUBLIC_VAPID_PUBLIC_KEY" valor={chaves.publica} />
              <CopiarTexto
                rotulo="VAPID_PRIVATE_KEY"
                valor={chaves.privada}
                ajuda="Chave secreta: cole só na Vercel e não compartilhe. Se fechar esta página, gere de novo."
              />
            </div>
          )}
        </div>
      )}

      {aparelhos.length > 0 && (
        <div>
          <p className="mb-1 font-medium text-slate-700">Aparelhos com notificação ativa</p>
          <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
            {aparelhos.map((a) => (
              <li key={a.nome} className="flex justify-between px-3 py-2">
                <span>{a.nome}</span>
                <span className={a.total ? "font-medium text-emerald-700" : "text-red-600"}>
                  {a.total ? `${a.total} aparelho(s)` : "nenhum"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
