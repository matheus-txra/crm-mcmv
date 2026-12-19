"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Bell, BellOff, BellRing, Loader2, Smartphone, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { enviarTeste, removerInscricao, salvarInscricao } from "@/app/actions/notificacoes";
import { cn } from "@/lib/utils";

type Estado = "carregando" | "sem-suporte" | "ios-instalar" | "sem-chave" | "negado" | "desativado" | "ativado";

const CHAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

function base64ParaUint8(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const bruto = atob(b64);
  const saida = new Uint8Array(bruto.length);
  for (let i = 0; i < bruto.length; i++) saida[i] = bruto.charCodeAt(i);
  return saida;
}

function ehIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function instaladoComoApp() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
}

async function registrarSW() {
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

/** Estado e ações das notificações deste aparelho. */
function useNotificacoes() {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const verificar = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setEstado(ehIOS() && !instaladoComoApp() ? "ios-instalar" : "sem-suporte");
      return;
    }
    if (!CHAVE_PUBLICA) {
      setEstado("sem-chave");
      return;
    }
    if (Notification.permission === "denied") {
      setEstado("negado");
      return;
    }
    const reg = await registrarSW();
    const insc = await reg.pushManager.getSubscription();
    setEstado(insc && Notification.permission === "granted" ? "ativado" : "desativado");
  }, []);

  useEffect(() => {
    verificar().catch(() => setEstado("sem-suporte"));
  }, [verificar]);

  const ativar = () =>
    iniciar(async () => {
      setErro(null);
      try {
        const permissao = await Notification.requestPermission();
        if (permissao !== "granted") {
          setEstado(permissao === "denied" ? "negado" : "desativado");
          return;
        }
        const reg = await registrarSW();
        await navigator.serviceWorker.ready;
        let insc = await reg.pushManager.getSubscription();
        if (!insc) {
          insc = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: base64ParaUint8(CHAVE_PUBLICA),
          });
        }
        const json = insc.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
        const r = await salvarInscricao(json, navigator.userAgent);
        if (!r.ok) throw new Error(r.erro);
        setEstado("ativado");
        const t = await enviarTeste();
        if (!t.ok) setErro(t.erro ?? "Ativado, mas o teste falhou.");
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Não foi possível ativar.");
      }
    });

  const desativar = () =>
    iniciar(async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const insc = await reg?.pushManager.getSubscription();
        if (insc) {
          await removerInscricao(insc.endpoint);
          await insc.unsubscribe();
        }
      } catch {
        // segue mesmo se falhar
      }
      setEstado("desativado");
    });

  const testar = () =>
    iniciar(async () => {
      setErro(null);
      try {
        const r = await enviarTeste();
        if (!r.ok) setErro(r.erro ?? "Falha no teste.");
      } catch {
        setErro("Erro no servidor ao enviar o teste. Tente de novo em instantes.");
      }
    });

  return { estado, erro, pendente, ativar, desativar, testar };
}

/** Botão pequeno (sino) para o topo e o menu lateral. */
export function BotaoNotificacoes({ variante = "menu" }: { variante?: "menu" | "topo" }) {
  const { estado, pendente, ativar } = useNotificacoes();
  if (estado === "carregando" || estado === "sem-suporte" || estado === "sem-chave") return null;

  const ativo = estado === "ativado";
  const Icone = pendente ? Loader2 : ativo ? BellRing : estado === "negado" ? BellOff : Bell;

  if (variante === "topo") {
    return (
      <Link
        href="/#notificacoes"
        className={cn("relative rounded-lg p-2", ativo ? "text-accent-400" : "text-brand-200 hover:bg-white/10")}
        aria-label="Notificações"
      >
        <Icone className={cn("h-5 w-5", pendente && "animate-spin")} />
        {!ativo && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent-500" />}
      </Link>
    );
  }

  return (
    <button
      onClick={ativo || estado === "negado" || estado === "ios-instalar" ? undefined : ativar}
      disabled={pendente}
      className={cn(
        "mx-3 mb-3 flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium",
        ativo ? "bg-white/5 text-brand-100" : "bg-accent-500 text-white hover:bg-accent-600"
      )}
    >
      <Icone className={cn("h-4 w-4 shrink-0", pendente && "animate-spin")} />
      {ativo
        ? "Notificações ativas neste aparelho"
        : estado === "negado"
          ? "Notificações bloqueadas no navegador"
          : estado === "ios-instalar"
            ? "Instale o app para receber avisos"
            : "Ativar notificações de lead"}
    </button>
  );
}

/** Cartão completo (dashboard), com instruções para cada caso. */
export function CartaoNotificacoes() {
  const { estado, erro, pendente, ativar, desativar, testar } = useNotificacoes();
  if (estado === "carregando") return null;

  const botao = "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:opacity-60";

  return (
    <section
      id="notificacoes"
      className={cn(
        "scroll-mt-24 rounded-xl p-4 ring-1",
        estado === "ativado" ? "bg-white ring-slate-200" : "bg-accent-50 ring-accent-200"
      )}
    >
      <div className="flex items-start gap-3">
        <span className={cn("rounded-lg p-2", estado === "ativado" ? "bg-emerald-50 text-emerald-700" : "bg-accent-500 text-white")}>
          {estado === "ativado" ? <BellRing className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1 text-sm">
          {estado === "ativado" && (
            <>
              <p className="font-semibold text-slate-900">Notificações ativas neste aparelho</p>
              <p className="text-slate-600">Você recebe um aviso quando um lead for distribuído para você.</p>
            </>
          )}
          {estado === "desativado" && (
            <>
              <p className="font-semibold text-slate-900">Ative as notificações de lead</p>
              <p className="text-slate-600">
                Receba um aviso no celular na hora em que um lead cair para você, mesmo com o CRM fechado. Ative em cada
                aparelho que você usa.
              </p>
            </>
          )}
          {estado === "negado" && (
            <>
              <p className="font-semibold text-slate-900">As notificações estão bloqueadas</p>
              <p className="text-slate-600">
                Libere nas configurações do navegador: toque no cadeado ao lado do endereço &gt; Permissões &gt;
                Notificações &gt; Permitir. Depois recarregue a página.
              </p>
            </>
          )}
          {estado === "ios-instalar" && (
            <>
              <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Smartphone className="h-4 w-4" /> No iPhone, instale o CRM primeiro
              </p>
              <p className="text-slate-600">
                Abra este endereço no <strong>Safari</strong>, toque em <strong>Compartilhar</strong> &gt;{" "}
                <strong>Adicionar à Tela de Início</strong>. Depois abra o CRM pelo ícone da Prospera e ative aqui. Precisa
                do iOS 16.4 ou mais novo.
              </p>
            </>
          )}
          {estado === "sem-suporte" && (
            <>
              <p className="font-semibold text-slate-900">Este navegador não aceita notificações</p>
              <p className="text-slate-600">No Android use o Chrome; no iPhone, instale o CRM pela tela de início (Safari).</p>
            </>
          )}
          {estado === "sem-chave" && (
            <>
              <p className="font-semibold text-slate-900">Notificações ainda não configuradas</p>
              <p className="text-slate-600">O gestor precisa gerar as chaves em Configurações &gt; Notificações.</p>
            </>
          )}

          {erro && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-red-700">{erro}</p>}

          <div className="mt-3 flex flex-wrap gap-2">
            {estado === "desativado" && (
              <button onClick={ativar} disabled={pendente} className={cn(botao, "bg-accent-500 text-white hover:bg-accent-600")}>
                {pendente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />} Ativar notificações
              </button>
            )}
            {estado === "ativado" && (
              <>
                <button onClick={testar} disabled={pendente} className={cn(botao, "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}>
                  {pendente && <Loader2 className="h-4 w-4 animate-spin" />} Enviar teste
                </button>
                <button onClick={desativar} disabled={pendente} className={cn(botao, "text-slate-500 hover:bg-slate-100")}>
                  Desativar
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------
// Alerta com som quando o CRM está aberto
// ---------------------------------------------------------------------

function tocarAlerta() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    const notas = [880, 1175, 1568];
    notas.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const ganho = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.16;
      ganho.gain.setValueAtTime(0.0001, t);
      ganho.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      ganho.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      osc.connect(ganho).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {
    // navegador bloqueou o som (precisa de um toque na página antes)
  }
}

interface Alerta {
  chave: string;
  leadId: string;
  nome: string;
  texto: string;
}

/**
 * Escuta os leads em tempo real. Toca um som e mostra um alerta quando
 * um lead é distribuído para o usuário (ou, para o gestor, quando chega lead novo).
 */
export function AlertaLeadNovo({ usuarioId, isAdmin }: { usuarioId: string; isAdmin: boolean }) {
  const [alertas, setAlertas] = useState<Alerta[]>([]);
  const vistos = useRef(new Set<string>());

  useEffect(() => {
    const supabase = createClient();
    const canal = supabase
      .channel("alerta-leads")
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, (payload) => {
        const l = payload.new as {
          id?: string;
          nome?: string;
          corretor_id?: string | null;
          status_aceite?: string;
          atribuido_em?: string | null;
        };
        if (!l?.id) return;

        let texto: string | null = null;
        if (l.status_aceite === "pendente" && l.corretor_id === usuarioId) {
          texto = "Lead novo para você. Assuma antes do prazo!";
        } else if (isAdmin && payload.eventType === "INSERT") {
          texto = "Lead novo chegou no CRM.";
        }
        if (!texto) return;

        const chave = `${l.id}-${l.atribuido_em ?? payload.eventType}`;
        if (vistos.current.has(chave)) return;
        vistos.current.add(chave);

        tocarAlerta();
        setAlertas((a) => [...a.slice(-2), { chave, leadId: l.id!, nome: l.nome ?? "Lead", texto: texto! }]);
        setTimeout(() => setAlertas((a) => a.filter((x) => x.chave !== chave)), 15000);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [usuarioId, isAdmin]);

  if (alertas.length === 0) return null;

  return (
    <div className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 space-y-2 sm:left-auto sm:right-4 sm:w-96">
      {alertas.map((a) => (
        <div key={a.chave} className="flex items-start gap-3 rounded-xl bg-brand-700 p-3 text-white shadow-2xl ring-2 ring-accent-500">
          <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-accent-400" />
          <Link href={`/leads/${a.leadId}`} className="min-w-0 flex-1" onClick={() => setAlertas((x) => x.filter((y) => y.chave !== a.chave))}>
            <p className="truncate font-semibold">{a.nome}</p>
            <p className="text-sm text-brand-100">{a.texto}</p>
            <p className="mt-1 text-xs font-semibold text-accent-400">Abrir lead →</p>
          </Link>
          <button onClick={() => setAlertas((x) => x.filter((y) => y.chave !== a.chave))} className="rounded p-1 hover:bg-white/10" aria-label="Fechar">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
