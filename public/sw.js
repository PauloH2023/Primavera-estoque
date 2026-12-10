/**
 * ============================================================================
 * Service worker do Primavera Estoque — faz o app abrir SEM INTERNET.
 * ----------------------------------------------------------------------------
 * - Telas (navegação): tenta a rede; sem rede, usa a última cópia guardada.
 * - Arquivos do app (JS, CSS, fontes, ícones, leitor de PDF): usa a cópia
 *   guardada e atualiza em segundo plano quando houver rede.
 * Os DADOS (relatórios, contagens) já ficam no navegador e não passam aqui.
 * Ao publicar mudanças grandes, aumente a VERSAO para limpar as cópias antigas.
 * ============================================================================
 */
const VERSAO = "primavera-estoque-v18";
const TELAS = [
  "/",
  "/tarefas",
  "/prioridades",
  "/conferencia",
  "/ajustes",
  "/inventario",
  "/estoque",
  "/negativos",
  "/zerados",
  "/minimo",
  "/cobertura",
  "/relatorio",
  "/importar",
  "/configuracoes",
  "/cadastro",
];
const BASE = [
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/favicon.ico",
  "/mascote/mascote-primavera.png",
  "/mascote/mascote-avatar.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(VERSAO).then(async (c) => {
      await c.addAll(BASE).catch(() => {});
      // guarda as telas uma a uma (se alguma falhar, as outras continuam)
      await Promise.all(TELAS.map((t) => c.add(t).catch(() => {})));
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const mesmoSite = url.origin === self.location.origin;
  const fonte = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (!mesmoSite && !fonte) return;

  // Telas: rede primeiro, cópia guardada se estiver sem internet
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copia = r.clone();
          caches.open(VERSAO).then((c) => c.put(url.pathname, copia));
          return r;
        })
        .catch(
          async () =>
            (await caches.match(url.pathname)) || (await caches.match("/")) || Response.error(),
        ),
    );
    return;
  }

  // Arquivos: cópia guardada na hora + atualização em segundo plano
  e.respondWith(
    caches.match(req).then((guardado) => {
      const rede = fetch(req)
        .then((r) => {
          if (r.ok || r.type === "opaque") {
            const copia = r.clone();
            caches.open(VERSAO).then((c) => c.put(req, copia));
          }
          return r;
        })
        .catch(() => guardado || Response.error());
      return guardado || rede;
    }),
  );
});
