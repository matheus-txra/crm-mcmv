/* Service worker do CRM Prospera: recebe e mostra as notificações push. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch (e) {
    dados = { title: "CRM Prospera", body: event.data ? event.data.text() : "" };
  }

  const titulo = dados.title || "CRM Prospera";
  const opcoes = {
    body: dados.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: dados.tag || undefined,
    renotify: !!dados.tag,
    requireInteraction: !!dados.requireInteraction,
    vibrate: [200, 100, 200, 100, 300],
    data: { url: dados.url || "/", extra: dados.extra || {} },
    actions: Array.isArray(dados.actions) ? dados.actions.slice(0, 2) : [],
  };

  event.waitUntil(self.registration.showNotification(titulo, opcoes));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const dados = event.notification.data || {};
  const extra = dados.extra || {};
  let destino = dados.url || "/";

  // Lembrete de retorno: "Feito" conclui sem abrir o app; "Reagendar" abre a tela para escolher novo horário
  if (event.action === "feito" && extra.leadId) {
    event.waitUntil(
      fetch("/api/retornos/concluir", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: extra.leadId }),
      })
        .then((r) => (r.ok ? null : self.clients.openWindow(destino)))
        .catch(() => self.clients.openWindow(destino))
    );
    return;
  }
  if (event.action === "reagendar") {
    destino += (destino.includes("?") ? "&" : "?") + "retorno=1";
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      for (const janela of janelas) {
        if (new URL(janela.url).origin === self.location.origin && "focus" in janela) {
          janela.navigate(destino);
          return janela.focus();
        }
      }
      return self.clients.openWindow(destino);
    })
  );
});
