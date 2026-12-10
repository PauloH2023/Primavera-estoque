/**
 * Intermediário do Cronos: a chamada sai do SERVIDOR do app (não do navegador),
 * evitando o bloqueio CORS. Só aceita o endereço oficial da API do Cronos —
 * não é um proxy aberto. Nada é guardado no servidor: credenciais e token
 * só passam na hora da chamada.
 */
import { createServerFn } from "@tanstack/react-start";

export const HOSTS_PERMITIDOS = ["edi.apicronos.com.br"];

export type PedidoProxy = {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
};

export function hostPermitido(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && HOSTS_PERMITIDOS.includes(u.hostname);
  } catch {
    return false;
  }
}

export const proxyCronos = createServerFn({ method: "POST" })
  .validator((d: PedidoProxy) => {
    if (!d || typeof d.url !== "string" || !hostPermitido(d.url))
      throw new Error("Endereço não permitido pelo intermediário (só a API oficial do Cronos).");
    if (d.method !== "GET" && d.method !== "POST") throw new Error("Método não permitido.");
    return d;
  })
  .handler(async ({ data }) => {
    const resp = await fetch(data.url, {
      method: data.method,
      headers: data.headers,
      ...(data.body != null ? { body: data.body } : {}),
    });
    return { status: resp.status, texto: await resp.text() };
  });
