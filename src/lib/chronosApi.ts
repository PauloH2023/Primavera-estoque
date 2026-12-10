/**
 * ============================================================================
 * PRIMAVERA Estoque — chronosApi.ts
 * ----------------------------------------------------------------------------
 * Conexão DIRETA (opcional) com a API do Chronos, só para LEITURA de estoque
 * e produtos. Fica desligada até alguém preencher em Configurações.
 *
 * ⚠️ IMPORTANTE — LEIA ANTES DE ATIVAR
 * 1. O formato exato da API do Chronos (endereço, rotas, nomes dos campos,
 *    tipo de chave) precisa ser pedido ao fornecedor/TI do Chronos. Por isso
 *    tudo aqui é CONFIGURÁVEL na tela, sem mexer no código.
 * 2. Este app roda no navegador. O servidor do Chronos precisa permitir
 *    acesso do navegador (CORS). Se aparecer "Failed to fetch", peça à TI
 *    para liberar CORS para o endereço do app, ou use um pequeno proxy local.
 * 3. Os dados são só LIDOS (GET). O único POST é o LOGIN, quando o modo de
 *    acesso é "login": o app recebe um token que expira (padrão 4 h) e
 *    renova sozinho 5 minutos antes de vencer (ou ao receber 401).
 *    O Chronos continua sendo o ERP oficial.
 * 4. Os dados da API passam pela MESMA validação das planilhas Excel
 *    (código, nome, saldo...) e ficam registrados no histórico de importações.
 *
 * Exemplo de resposta que funciona com a configuração padrão:
 *   [ { "codigo": "1001", "descricao": "Água 500ml", "saldo": 120,
 *       "estoqueMinimo": 50, "unidade": "CX", "grupo": "Bebidas" } ]
 * Se a lista vier dentro de um objeto, ex.: { "dados": { "itens": [...] } },
 * preencha "Caminho da lista" com: dados.itens
 * ============================================================================
 */
import type { Parsed, Field } from "./importer";
import {
  defaultChronosApi,
  getState,
  setState,
  type AuthChronos,
  type ChronosApiConfig,
} from "./store";
import { proxyCronos } from "./cronosProxy";

/* ------------------------- Configuração pronta do Cronos ------------------------- */

/**
 * Configuração oficial da API do Cronos (manual api-reference):
 * login POST /api/v1/auth?client_id=…&secret_id=… → { "token" } válido 4 h;
 * produtos em /api/v1/produto/paginado (page, pageSize ≤ 500, 404 = fim).
 * Mantém o client_id e o secret que já estiverem digitados (nunca vêm no código).
 */
export function configCronos(atual: ChronosApiConfig): ChronosApiConfig {
  return {
    ...defaultChronosApi,
    ativo: atual.ativo,
    ultimoSync: atual.ultimoSync,
    baseUrl: "https://edi.apicronos.com.br/api/v1",
    rotaEstoque: "/produto/paginado",
    rotaProdutos: "",
    paginado: true,
    tamanhoPagina: 500,
    intermediario: true,
    auth: {
      ...atual.auth,
      modo: "login",
      urlLogin: "/auth",
      formato: "query",
      campoUsuario: "client_id",
      campoSenha: "secret_id",
      extras: "",
      caminhoToken: "token",
      caminhoValidade: "",
      validadeHoras: 4,
      cabecalho: "Authorization",
      prefixo: "Bearer ",
    },
    campos: {
      lista: "",
      codigo: "codigo",
      nome: "descricao",
      saldo: "estoqueAtual",
      minimo: "",
      unidade: "unidade",
      consumo: "",
      categoria: "nomegrupo",
      preco: "precovenda",
    },
  };
}

/* ------------------------------ Chamada HTTP ------------------------------ */

type Resposta = { status: number; texto: string };

/** Chama a API direto do navegador ou pelo intermediário do app (sem CORS). */
async function chamar(
  cfg: ChronosApiConfig,
  url: string,
  method: "GET" | "POST",
  headers: Record<string, string>,
  body?: string,
): Promise<Resposta> {
  if (cfg.intermediario) {
    try {
      return await proxyCronos({
        data: { url, method, headers, ...(body != null ? { body } : {}) },
      });
    } catch (e) {
      throw new Error(
        `O intermediário do app não conseguiu falar com o Cronos: ${(e as Error).message}`,
      );
    }
  }
  const resp = await fetch(url, { method, headers, ...(body != null ? { body } : {}) });
  return { status: resp.status, texto: await resp.text() };
}

function lerJson(texto: string): unknown {
  if (!texto.trim()) return null;
  return JSON.parse(texto) as unknown;
}

/* ----------------------------- Token com validade ----------------------------- */

/** Renova o token quando faltam menos de 5 minutos para vencer. */
const MARGEM_MS = 5 * 60 * 1000;

/** O token atual ainda vale? */
export function tokenValido(a: AuthChronos, agora = Date.now()): boolean {
  return !!a.tokenAtual && !!a.expiraEm && new Date(a.expiraEm).getTime() - agora > MARGEM_MS;
}

/**
 * Lê o token e a validade da resposta do login. A validade vem de
 * `caminhoValidade` (segundos, como o "expires_in" do OAuth, ou uma data);
 * se não vier, vale `validadeHoras` (padrão 4 h).
 */
export function lerRespostaLogin(
  a: AuthChronos,
  json: unknown,
  agora = Date.now(),
): { token: string; expiraEm: string } {
  const token = pegar(json, a.caminhoToken);
  if (typeof token !== "string" || !token)
    throw new Error(
      `O login respondeu, mas não encontrei o token em "${a.caminhoToken}". Ajuste o "Caminho do token".`,
    );
  const v = a.caminhoValidade ? pegar(json, a.caminhoValidade) : undefined;
  let expira = agora + (a.validadeHoras || 4) * 36e5;
  if (typeof v === "number" && v > 0) expira = agora + v * 1000;
  else if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    const d = Date.parse(v);
    if (Number.isFinite(n) && n > 0) expira = agora + n * 1000;
    else if (Number.isFinite(d)) expira = d;
  }
  return { token, expiraEm: new Date(expira).toISOString() };
}

/** Faz o login no Chronos e guarda o novo token (com a validade). */
export async function gerarToken(cfg: ChronosApiConfig): Promise<AuthChronos> {
  const a = cfg.auth;
  if (!a.usuario.trim() || !a.senha)
    throw new Error("Informe usuário e senha (ou client_id e secret) do login.");
  let extras: Record<string, unknown> = {};
  if (a.extras.trim()) {
    try {
      extras = JSON.parse(a.extras) as Record<string, unknown>;
    } catch {
      throw new Error(
        '"Campos extras do login" não é um JSON válido. Ex.: {"grant_type":"password"}',
      );
    }
  }
  const dados: Record<string, unknown> = {
    ...extras,
    [a.campoUsuario]: a.usuario,
    [a.campoSenha]: a.senha,
  };
  let url = /^https?:\/\//i.test(a.urlLogin) ? a.urlLogin : montarUrl(cfg, a.urlLogin);
  const pares = Object.entries(dados).map(([k, v]) => [k, String(v)]);
  let body: string | undefined;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (a.formato === "query") {
    // Cronos: client_id e secret_id vão no endereço (POST sem corpo)
    url += (url.includes("?") ? "&" : "?") + new URLSearchParams(pares).toString();
  } else if (a.formato === "form") {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(pares).toString();
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(dados);
  }
  let resp: Resposta;
  try {
    resp = await chamar(cfg, url, "POST", headers, body);
  } catch (e) {
    throw new Error(
      cfg.intermediario
        ? (e as Error).message
        : "Não foi possível chegar ao login do Chronos (endereço, rede ou CORS). Tente ligar o intermediário do app.",
    );
  }
  if (resp.status === 429)
    throw new Error("Muitas tentativas de login (limite 5 por minuto). Aguarde 1 minuto.");
  if (resp.status === 400 || resp.status === 401 || resp.status === 403)
    throw new Error("Login recusado: confira o client_id e o secret (ou usuário e senha).");
  if (resp.status < 200 || resp.status >= 300)
    throw new Error(`O login do Chronos respondeu com erro ${resp.status}.`);
  let json: unknown = null;
  try {
    json = lerJson(resp.texto);
  } catch {
    /* sem JSON: lerRespostaLogin avisa */
  }
  const { token, expiraEm } = lerRespostaLogin(a, json);
  const novo = { ...a, tokenAtual: token, expiraEm };
  setState((s) => ({ ...s, chronosApi: { ...s.chronosApi, auth: novo } }));
  return novo;
}

/** Token para usar agora: o fixo, o atual (se ainda vale) ou um novo login. */
export async function obterToken(cfg: ChronosApiConfig, forcar = false): Promise<string> {
  if (cfg.auth.modo === "fixo") return cfg.token.trim();
  const atual = getState().chronosApi.auth;
  if (!forcar && tokenValido(atual)) return atual.tokenAtual;
  return (await gerarToken(cfg)).tokenAtual;
}

/** Lê um campo aninhado: pegar({a:{b:1}}, "a.b") → 1 */
export function pegar(obj: unknown, caminho: string): unknown {
  if (!caminho) return obj;
  return caminho
    .split(".")
    .reduce<unknown>(
      (o, k) =>
        o != null && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined,
      obj,
    );
}

function montarUrl(cfg: ChronosApiConfig, rota: string) {
  const base = cfg.baseUrl.trim().replace(/\/+$/, "");
  const r = rota.trim();
  if (!base) throw new Error("Informe o endereço da API do Chronos em Configurações.");
  return r ? `${base}/${r.replace(/^\/+/, "")}` : base;
}

/** Faz um GET na API do Chronos com o token (renova e tenta de novo uma vez se vier 401).
 *  404 devolve null (no Cronos significa "nenhum registro" / fim das páginas). */
async function getJson(cfg: ChronosApiConfig, rota: string, renovado = false): Promise<unknown> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = await obterToken(cfg, renovado);
  // Cabeçalho configurável: "Authorization: Bearer <token>" (padrão) ou outro, ex.: "X-Api-Key: <token>"
  if (token) headers[cfg.auth.cabecalho || "Authorization"] = `${cfg.auth.prefixo ?? ""}${token}`;
  let resp: Resposta;
  try {
    resp = await chamar(cfg, montarUrl(cfg, rota), "GET", headers);
  } catch (e) {
    throw new Error(
      cfg.intermediario
        ? (e as Error).message
        : "Não foi possível conectar. Verifique o endereço, a rede e se o Chronos libera acesso pelo navegador (CORS) — ou ligue o intermediário do app.",
    );
  }
  if (resp.status === 401 && cfg.auth.modo === "login" && !renovado)
    return getJson(cfg, rota, true); // token venceu antes do previsto: renova e tenta de novo
  if (resp.status === 401 || resp.status === 403)
    throw new Error("Acesso negado pelo Chronos. Confira a chave (token) ou o login.");
  if (resp.status === 404) return null;
  if (resp.status < 200 || resp.status >= 300)
    throw new Error(`O Chronos respondeu com erro ${resp.status}.`);
  try {
    return lerJson(resp.texto);
  } catch {
    throw new Error("A resposta do Chronos não está em JSON.");
  }
}

/** Rota com a página: /produto/paginado → /produto/paginado?page=2&pageSize=500 */
export function rotaDaPagina(rota: string, pagina: number, tamanho: number) {
  const sep = rota.includes("?") ? "&" : "?";
  return `${rota}${sep}page=${pagina}&pageSize=${Math.min(Math.max(tamanho || 50, 1), 500)}`;
}

/** Busca a lista inteira: uma chamada, ou página por página até o fim (404 ou lista vazia). */
async function buscarLista(cfg: ChronosApiConfig, rota: string) {
  if (!cfg.paginado) {
    const json = await getJson(cfg, rota);
    return json === null ? [] : extrairLista(cfg, json);
  }
  const tudo: Record<string, unknown>[] = [];
  for (let pagina = 1; pagina <= 200; pagina++) {
    const json = await getJson(cfg, rotaDaPagina(rota, pagina, cfg.tamanhoPagina));
    if (json === null) break;
    const lista = extrairLista(cfg, json);
    tudo.push(...lista);
    if (lista.length === 0 || lista.length < Math.min(cfg.tamanhoPagina || 50, 500)) break;
  }
  return tudo;
}

function extrairLista(cfg: ChronosApiConfig, json: unknown): Record<string, unknown>[] {
  const lista = pegar(json, cfg.campos.lista);
  if (!Array.isArray(lista))
    throw new Error(
      `Não encontrei a lista de produtos${cfg.campos.lista ? ` em "${cfg.campos.lista}"` : ""}. Ajuste o "Caminho da lista".`,
    );
  return lista as Record<string, unknown>[];
}

/**
 * Busca o estoque (e, se configurado, o cadastro de produtos) e devolve no
 * mesmo formato de uma planilha lida, para usar a validação do importer.
 */
export async function buscarEstoqueChronos(
  cfg: ChronosApiConfig,
): Promise<{ parsed: Parsed; map: Record<Field, number> }> {
  const estoque = await buscarLista(cfg, cfg.rotaEstoque);

  // Cadastro de produtos (opcional): completa nome/unidade/grupo/mínimo
  const cadastro = new Map<string, Record<string, unknown>>();
  if (cfg.rotaProdutos.trim()) {
    for (const p of await buscarLista(cfg, cfg.rotaProdutos))
      cadastro.set(String(pegar(p, cfg.campos.codigo) ?? ""), p);
  }

  const ordem: Field[] = [
    "codigo",
    "nome",
    "saldo",
    "minimo",
    "unidade",
    "consumo",
    "categoria",
    "preco",
  ];
  const valor = (item: Record<string, unknown>, f: Field) => {
    const caminho = cfg.campos[f];
    if (!caminho) return "";
    const v = pegar(item, caminho);
    if (v != null && v !== "") return v;
    const cad = cadastro.get(String(pegar(item, cfg.campos.codigo) ?? ""));
    return cad ? (pegar(cad, caminho) ?? "") : "";
  };

  const parsed: Parsed = {
    fileName: `API Chronos (${new Date().toLocaleString("pt-BR")})`,
    headers: ordem,
    rows: estoque.map((item) => ordem.map((f) => valor(item, f))),
    headerRow: 0,
  };
  const map = Object.fromEntries(ordem.map((f, i) => [f, cfg.campos[f] ? i : -1])) as Record<
    Field,
    number
  >;
  return { parsed, map };
}

/** Teste rápido: mostra quantos itens vieram e o primeiro deles. */
export async function testarConexao(cfg: ChronosApiConfig) {
  const rota = cfg.paginado ? rotaDaPagina(cfg.rotaEstoque, 1, cfg.tamanhoPagina) : cfg.rotaEstoque;
  const json = await getJson(cfg, rota);
  const lista = json === null ? [] : extrairLista(cfg, json);
  return { total: lista.length, exemplo: lista[0] ?? null };
}
