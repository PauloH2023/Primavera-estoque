/**
 * ============================================================================
 * PRIMAVERA Estoque — fichas.ts (ficha complementar do produto)
 * ----------------------------------------------------------------------------
 * Igual à aba "Código de Barras" do Cronos: cada produto tem uma LISTA de
 * códigos, um por embalagem (UN, P15, P30, P60, FD-E...), e cada embalagem
 * diz quantas UN contém. Com isso o app:
 *   - acha o produto e a embalagem ao bipar qualquer código;
 *   - conta por embalagem e converte para a unidade do sistema;
 *   - aplica o multiplicador (150* + bipe).
 *
 * Códigos "Não GTIN" do Cronos são ACEITOS (estão impressos nas caixas).
 * Só não pode o mesmo código em dois produtos.
 *
 * Guardada À PARTE da tabela de referência das Respostas Tarefas.
 * ============================================================================
 */
import * as XLSX from "xlsx";
import { getState, setState, type CodigoBarras, type FichaProduto } from "./store";

const agora = () => new Date().toISOString();
const usuario = () => getState().rules.usuario || "Auxiliar de Logística";

/* ----------------------------- Códigos ----------------------------- */

/** Deixa só os números do código (e corrige número que o Excel guardou como 7.89E+12). */
export function normalizarGtin(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v)) : "";
  return String(v).replace(/\D/g, "");
}

/** Confere se o código segue o padrão GTIN (só informativo: "GTIN" ou "Não GTIN"). */
export function gtinValido(gtin: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(gtin)) return false;
  const nums = gtin.split("").map(Number);
  const dv = nums.pop()!;
  const soma = nums.reverse().reduce((t, n, i) => t + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === dv;
}

/** Código de barras aceitável: só números, de 6 a 14 dígitos. */
export const codigoAceito = (c: string) => /^\d{6,14}$/.test(c);

/** Padroniza a unidade como no Cronos: "fd e" → "FD-E", "un" → "UN". */
export function normalizarUnid(u: unknown): string {
  const t = String(u ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .trim()
    .replace(/\s+/g, "-");
  if (["UND", "UNID", "UNIDADE", "U"].includes(t)) return "UN";
  if (["FDE", "FD-E", "FARDO", "FD"].includes(t)) return t === "FD" ? "FD" : "FD-E";
  return t;
}

/** Quantas UN a embalagem contém, deduzido pelo nome (UN = 1, P15 = 15...). Senão null. */
export function fatorPadrao(unid: string): number | null {
  const u = normalizarUnid(unid);
  if (u === "UN") return 1;
  const m = u.match(/^(?:P|PC|PCT|CX|DP|DISPLAY)-?(\d+)$/);
  return m ? Number(m[1]) : null;
}

const vazia = (): FichaProduto => ({
  codigos: [],
  conversoes: {},
  endereco: "",
  maximo: null,
  observacao: "",
  atualizadoEm: "",
  historico: [],
});

export function fichaDe(codigo: string): FichaProduto {
  return getState().fichas[codigo] ?? vazia();
}

/** De quem é um código de barras: produto e embalagem. */
export function acharGtin(
  codigo: string,
  fichas: Record<string, FichaProduto> = getState().fichas,
): { codigo: string; unid: string; fator: number | null } | null {
  if (!codigo) return null;
  for (const [cod, f] of Object.entries(fichas)) {
    const c = f.codigos.find((x) => x.codigo === codigo);
    if (c) return { codigo: cod, unid: c.unid, fator: c.fator };
  }
  return null;
}

/* ----------------------------- Multiplicador ----------------------------- */

/**
 * Multiplicador de leitura: "150*7891000100103" (ou "150x…") = 150 da
 * embalagem bipada. Sem multiplicador, vale 1.
 */
export function separarMultiplicador(termo: string): { qtd: number; codigo: string } | null {
  const m = termo.trim().match(/^(\d+(?:[.,]\d+)?)\s*[*xX×]\s*(.+)$/);
  if (!m) return { qtd: 1, codigo: termo.trim() };
  const qtd = Number(m[1]!.replace(",", "."));
  if (!Number.isFinite(qtd) || qtd <= 0) return null;
  return { qtd, codigo: m[2]!.trim() };
}

/* ----------------------------- Embalagens e conversão ----------------------------- */

export type EmbalagemProduto = { unid: string; fator: number | null };

/**
 * Embalagens em que o produto pode ser contado: as dos códigos de barras,
 * mais a unidade do sistema e UN. Da maior para a menor.
 */
export function embalagensDoProduto(unidadeSistema: string, f?: FichaProduto): EmbalagemProduto[] {
  const mapa = new Map<string, number | null>();
  // 1º a tabela de conversão; depois o que estiver nos códigos de barras
  for (const [u, n] of Object.entries(f?.conversoes ?? {})) mapa.set(normalizarUnid(u), n);
  for (const c of f?.codigos ?? []) {
    const u = normalizarUnid(c.unid);
    if (!mapa.has(u) || mapa.get(u) == null) mapa.set(u, c.fator ?? fatorPadrao(u));
  }
  const sis = normalizarUnid(unidadeSistema);
  if (sis && !mapa.has(sis)) mapa.set(sis, fatorPadrao(sis));
  if (mapa.size > 1 && !mapa.has("UN")) mapa.set("UN", 1);
  return [...mapa.entries()]
    .map(([unid, fator]) => ({ unid, fator }))
    .sort((a, b) => (b.fator ?? 0) - (a.fator ?? 0));
}

/** Contagem por embalagem: unid → quantidade. */
export type ContagemEmbalagens = Record<string, number>;

/**
 * Converte a contagem por embalagem para a unidade do sistema.
 * Ex.: sistema FD-E (1 FD-E = 120 UN), contou 2 FD-E + 1 P60 → 2,5 FD-E.
 * Devolve erro (texto) quando falta saber quantas UN tem alguma embalagem.
 */
export function converterContagem(
  c: ContagemEmbalagens,
  unidadeSistema: string,
  f?: FichaProduto,
): { total: number; erro: null } | { total: null; erro: string } {
  const sis = normalizarUnid(unidadeSistema);
  const usadas = Object.entries(c).filter(([, q]) => q);
  // Tudo na própria unidade do sistema: não precisa converter
  if (usadas.every(([u]) => normalizarUnid(u) === sis))
    return { total: +usadas.reduce((t, [, q]) => t + q, 0).toFixed(4), erro: null };
  const fatores = new Map(embalagensDoProduto(unidadeSistema, f).map((e) => [e.unid, e.fator]));
  const fatorSis = fatores.get(sis) ?? fatorPadrao(sis);
  if (!fatorSis) return { total: null, erro: `Falta informar quantas UN tem 1 ${sis}.` };
  let emUn = 0;
  for (const [u, q] of usadas) {
    const fu = fatores.get(normalizarUnid(u)) ?? fatorPadrao(u);
    if (!fu) return { total: null, erro: `Falta informar quantas UN tem 1 ${normalizarUnid(u)}.` };
    emUn += q * fu;
  }
  return { total: +(emUn / fatorSis).toFixed(4), erro: null };
}

/* ----------------------------- Edição manual ----------------------------- */

export type DadosFicha = {
  codigos: CodigoBarras[];
  conversoes: Record<string, number>;
  endereco: string;
  maximo: number | null;
  observacao: string;
};

/** Confere antes de salvar. Devolve a mensagem de erro, ou null se está tudo certo. */
export function validarFicha(produto: string, d: DadosFicha): string | null {
  const vistos = new Set<string>();
  for (const c of d.codigos) {
    if (!codigoAceito(c.codigo))
      return `Código de barras "${c.codigo}" inválido: use só números (6 a 14 dígitos).`;
    if (!c.unid.trim()) return `Informe a unidade (UN, P15, FD-E...) do código ${c.codigo}.`;
    if (vistos.has(c.codigo)) return `O código ${c.codigo} está repetido neste produto.`;
    vistos.add(c.codigo);
    const dono = acharGtin(c.codigo);
    if (dono && dono.codigo !== produto)
      return `O código ${c.codigo} já está no produto ${dono.codigo} (${dono.unid}).`;
    if (c.fator !== null && (!Number.isFinite(c.fator) || c.fator <= 0))
      return `A quantidade de UN do código ${c.codigo} precisa ser maior que zero.`;
  }
  for (const [u, n] of Object.entries(d.conversoes))
    if (!Number.isFinite(n) || n <= 0) return `A conversão de ${u} precisa ser maior que zero.`;
  if (d.maximo !== null && (!Number.isFinite(d.maximo) || d.maximo < 0))
    return "O estoque máximo precisa ser um número maior ou igual a zero.";
  return null;
}

const txtCodigo = (c: CodigoBarras) =>
  `${c.codigo} (${c.unid}${c.fator ? ` = ${c.fator} UN` : ""})`;

/** Lista legível do que mudou (para o histórico e a prévia). */
function diferencas(a: DadosFicha, b: DadosFicha): string[] {
  const out: string[] = [];
  const mapaA = new Map(a.codigos.map((c) => [c.codigo, c]));
  const mapaB = new Map(b.codigos.map((c) => [c.codigo, c]));
  for (const c of b.codigos) {
    const antes = mapaA.get(c.codigo);
    if (!antes) out.push(`+ código ${txtCodigo(c)}`);
    else if (antes.unid !== c.unid || antes.fator !== c.fator)
      out.push(`código ${txtCodigo(antes)} → ${txtCodigo(c)}`);
  }
  for (const c of a.codigos) if (!mapaB.has(c.codigo)) out.push(`− código ${txtCodigo(c)}`);
  for (const u of new Set([...Object.keys(a.conversoes ?? {}), ...Object.keys(b.conversoes)]))
    if ((a.conversoes ?? {})[u] !== b.conversoes[u])
      out.push(`1 ${u} = ${(a.conversoes ?? {})[u] ?? "?"} → ${b.conversoes[u] ?? "?"} UN`);
  const campos: [keyof DadosFicha, string][] = [
    ["endereco", "Endereço"],
    ["maximo", "Máximo"],
    ["observacao", "Observação"],
  ];
  for (const [k, rot] of campos)
    if (String(a[k] ?? "") !== String(b[k] ?? ""))
      out.push(
        `${rot}: ${a[k] === null || a[k] === "" ? "vazio" : a[k]} → ${b[k] === null || b[k] === "" ? "vazio" : b[k]}`,
      );
  return out;
}

/** Salva a ficha de um produto, registrando no histórico o que mudou. */
export function salvarFicha(produto: string, d: DadosFicha, origem = "Editado na tela") {
  const limpo: DadosFicha = {
    codigos: d.codigos.map((c) => ({
      codigo: normalizarGtin(c.codigo),
      unid: normalizarUnid(c.unid),
      fator: c.fator ?? d.conversoes[normalizarUnid(c.unid)] ?? fatorPadrao(c.unid),
    })),
    conversoes: Object.fromEntries(
      Object.entries(d.conversoes).map(([u, n]) => [normalizarUnid(u), n]),
    ),
    endereco: d.endereco.trim(),
    maximo: d.maximo,
    observacao: d.observacao.trim(),
  };
  const erro = validarFicha(produto, limpo);
  if (erro) throw new Error(erro);
  setState((s) => {
    const atual = s.fichas[produto] ?? vazia();
    const mudou = diferencas(atual, limpo);
    if (!mudou.length) return s;
    return {
      ...s,
      fichas: {
        ...s.fichas,
        [produto]: {
          ...atual,
          ...limpo,
          atualizadoEm: agora(),
          historico: [
            ...atual.historico,
            { data: agora(), usuario: usuario(), acao: `${origem} · ${mudou.join(" · ")}` },
          ],
        },
      },
    };
  });
}

/* ----------------------------- Importação em lote ----------------------------- */

/** Uma linha da planilha = um código de barras de um produto (formato do Cronos). */
export type LinhaFicha = {
  linha: number;
  produto: string;
  codigo: string; // código de barras
  unid: string; // vazio = deduzir
  fator: number | null | undefined;
  endereco?: string | undefined;
  maximo?: number | null | undefined;
};

const chave = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Nomes de coluna aceitos (comparados sem acento, espaço ou pontuação). */
const ALIAS = {
  produto: ["codigo", "cod", "codproduto", "codigoproduto", "codprod", "sku", "codigointerno"],
  barras: [
    "codigodebarras",
    "codbarras",
    "codigobarras",
    "codbarra",
    "barras",
    "gtin",
    "ean",
    "gtinean",
    "ean13",
    "dun14",
  ],
  unid: ["unid", "unidade", "un", "und", "embalagem", "unidembalagem", "umfinal", "um"],
  leitura: ["leitura"],
  fator: [
    "quantasuncontem",
    "qtdun",
    "quantidadeun",
    "fator",
    "fatorconversao",
    "fatorconversaoqtd",
    "unporembalagem",
    "unidadesporembalagem",
    "qtdembalagem",
  ],
  endereco: ["endereco", "enderecoarmazenagem", "localizacao", "local", "posicao"],
  maximo: ["estoquemaximo", "maximo", "estmax", "qtdmaxima", "max"],
};

const numero = (v: unknown): number | null => {
  if (v == null || String(v).trim() === "") return null;
  if (typeof v === "number") return v;
  const t = String(v).trim();
  const n = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Unidade deduzida quando a planilha não traz a coluna "Unid" (padrão visto
 * no Cronos): 14 dígitos começando com 9 = FD-E; 13 dígitos = UN.
 */
export function deduzirUnid(codigo: string): string {
  if (codigo.length === 14 && codigo.startsWith("9")) return "FD-E";
  if (codigo.length === 13) return "UN";
  return "";
}

/**
 * Quantas UN a embalagem contém. Aceita o "Fator Conversão (Qtd)" do Cronos
 * (0,00222 = 1/450 → 450) e a "Leitura" ("1 FD-E contém 450 UN").
 */
function lerFator(fator: unknown, leitura: unknown): number | null | undefined {
  const m = String(leitura ?? "").match(/cont[eé]m\s*([\d.,]+)/i);
  if (m) return numero(m[1]);
  const n = numero(fator);
  if (n === null) return undefined;
  if (Number.isFinite(n) && n > 0 && n < 1) return Math.round(1 / n);
  return n;
}

/** Lê a planilha (Excel ou CSV) e devolve as linhas reconhecidas. */
export async function lerPlanilhaFichas(file: File) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0] ?? ""];
  if (!ws) throw new Error("A planilha está vazia.");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
  return lerLinhas(rows);
}

/** Parte separada para poder testar sem arquivo. */
export function lerLinhas(rows: unknown[][]): {
  linhas: LinhaFicha[];
  colunas: string[];
  inativos: number;
} {
  const hi = rows.slice(0, 20).findIndex((r) => r.some((c) => ALIAS.produto.includes(chave(c))));
  if (hi < 0) throw new Error('Não encontrei a coluna "Código" nas primeiras linhas da planilha.');
  const head = rows[hi]!.map(chave);
  const col = (k: keyof typeof ALIAS) => head.findIndex((h) => ALIAS[k].includes(h));
  const c = {
    produto: col("produto"),
    barras: col("barras"),
    unid: col("unid"),
    fator: col("fator"),
    leitura: col("leitura"),
    endereco: col("endereco"),
    maximo: col("maximo"),
  };
  const colunas = (Object.keys(c) as (keyof typeof c)[]).filter(
    (k) => k !== "produto" && c[k] >= 0,
  );
  if (
    c.barras < 0 &&
    c.endereco < 0 &&
    c.maximo < 0 &&
    (c.unid < 0 || (c.fator < 0 && c.leitura < 0))
  )
    throw new Error(
      'Não encontrei a coluna "Código de Barras" nem a tabela de conversão (Unid + quantidade).',
    );
  // Produtos marcados como inativos no Cronos ficam de fora
  const cInativo = head.findIndex((h) => h === "inativo");
  const sim = (v: unknown) => ["verdadeiro", "sim", "true", "1", "x", "s"].includes(chave(v));
  let inativos = 0;
  const linhas: LinhaFicha[] = [];
  rows.slice(hi + 1).forEach((r, i) => {
    const produto = String(r[c.produto] ?? "")
      .trim()
      .replace(/\.0+$/, "");
    if (!produto) return;
    if (cInativo >= 0 && sim(r[cInativo])) {
      inativos++;
      return;
    }
    const codigo = c.barras >= 0 ? normalizarGtin(r[c.barras]) : "";
    const unid = c.unid >= 0 ? normalizarUnid(r[c.unid]) : "";
    linhas.push({
      linha: hi + i + 2,
      produto,
      codigo,
      unid: unid || deduzirUnid(codigo),
      fator: lerFator(
        c.fator >= 0 ? r[c.fator] : undefined,
        c.leitura >= 0 ? r[c.leitura] : undefined,
      ),
      endereco: c.endereco >= 0 ? String(r[c.endereco] ?? "").trim() || undefined : undefined,
      maximo: c.maximo >= 0 ? (numero(r[c.maximo]) ?? undefined) : undefined,
    });
  });
  return { linhas, colunas, inativos };
}

export type MudancaFicha =
  | { tipo: "alterar"; codigo: string; nome: string; campos: string[]; dados: DadosFicha }
  | { tipo: "igual"; codigo: string; nome: string }
  | { tipo: "recusado"; codigo: string; nome: string; motivo: string; linha: number };

/**
 * Compara a planilha com o que já existe e agrupa por produto. Nada é
 * apagado: códigos novos são ACRESCENTADOS; código já existente pode ter a
 * unidade/quantidade atualizada. `nomes` = código → nome dos produtos
 * cadastrados (códigos fora do cadastro são recusados).
 */
export function previaFichas(
  linhas: LinhaFicha[],
  nomes: Record<string, string>,
  atuais: Record<string, FichaProduto>,
): MudancaFicha[] {
  const res: MudancaFicha[] = [];
  const dono = new Map<string, string>();
  for (const [cod, f] of Object.entries(atuais)) for (const c of f.codigos) dono.set(c.codigo, cod);
  const novos = new Map<string, DadosFicha>();
  const ordem: string[] = [];
  const recusar = (l: LinhaFicha, motivo: string) =>
    res.push({
      tipo: "recusado",
      codigo: l.produto,
      nome: nomes[l.produto] ?? "—",
      motivo,
      linha: l.linha,
    });

  for (const l of linhas) {
    if (!nomes[l.produto]) {
      recusar(l, "Produto não está no cadastro");
      continue;
    }
    if (!novos.has(l.produto)) {
      const a = atuais[l.produto] ?? vazia();
      novos.set(l.produto, {
        codigos: a.codigos.map((x) => ({ ...x })),
        conversoes: { ...a.conversoes },
        endereco: a.endereco,
        maximo: a.maximo,
        observacao: a.observacao,
      });
      ordem.push(l.produto);
    }
    const d = novos.get(l.produto)!;
    if (l.endereco !== undefined) d.endereco = l.endereco;
    if (l.maximo !== undefined) {
      if (l.maximo !== null && (!Number.isFinite(l.maximo) || l.maximo < 0)) {
        recusar(l, "Estoque máximo inválido");
        continue;
      }
      d.maximo = l.maximo;
    }
    if (l.fator !== undefined && l.fator !== null && (!Number.isFinite(l.fator) || l.fator <= 0)) {
      recusar(l, "Quantidade de UN inválida");
      continue;
    }
    // Linha da tabela de conversão (Unid + quantidade, com ou sem código de barras)
    if (l.unid && l.fator) {
      d.conversoes[l.unid] = l.fator;
      for (const x of d.codigos) if (x.unid === l.unid) x.fator = l.fator;
    }
    if (!l.codigo) continue;
    if (!codigoAceito(l.codigo)) {
      recusar(l, `Código de barras inválido (${l.codigo})`);
      continue;
    }
    if (dono.has(l.codigo) && dono.get(l.codigo) !== l.produto) {
      recusar(l, `Código ${l.codigo} já pertence ao produto ${dono.get(l.codigo)}`);
      continue;
    }
    if (!l.unid) {
      recusar(l, `Não sei a unidade do código ${l.codigo}: inclua a coluna "Unid"`);
      continue;
    }
    const existente = d.codigos.find((x) => x.codigo === l.codigo);
    const fator = l.fator ?? existente?.fator ?? d.conversoes[l.unid] ?? fatorPadrao(l.unid);
    if (existente) {
      existente.unid = l.unid;
      existente.fator = fator;
    } else d.codigos.push({ codigo: l.codigo, unid: l.unid, fator });
    dono.set(l.codigo, l.produto);
  }

  for (const p of ordem) {
    const d = novos.get(p)!;
    const a = atuais[p] ?? vazia();
    const campos = diferencas(a, d);
    res.push(
      campos.length
        ? { tipo: "alterar", codigo: p, nome: nomes[p]!, campos, dados: d }
        : { tipo: "igual", codigo: p, nome: nomes[p]! },
    );
  }
  return res;
}

/** Grava as alterações confirmadas na prévia. Devolve quantos produtos mudaram. */
export function aplicarFichas(mudancas: MudancaFicha[], arquivo: string) {
  let n = 0;
  for (const m of mudancas) {
    if (m.tipo !== "alterar") continue;
    salvarFicha(m.codigo, m.dados, `Importado da planilha ${arquivo}`);
    n++;
  }
  return n;
}

/* ----------------- Tabela de Produtos Cód. Barras (planilha) ----------------- */

/**
 * Uma linha da "TABELA DE PRODUTOS COD BARRAS" do Cronos:
 * Inativo | Código | Nome do Produto | Estoque | Cód. Barras.
 * A coluna Estoque é IGNORADA (o Chronos é a fonte da verdade do estoque).
 * Diferente da importação da aba "Código de Barras" (lerLinhas), esta
 * MANTÉM os inativos: o código fica registrado e o produto entra na lista
 * de inativos (não aparece nas buscas de novos lançamentos, mas a bipagem
 * avisa que está inativo).
 */
export type LinhaTabelaBarras = {
  linha: number;
  codigo: string; // código do produto no Cronos
  nome: string; // nome como está na planilha (só para a prévia)
  inativo: boolean;
  barras: string; // só números, sem espaços
};

/** Lê a planilha no formato da Tabela de Produtos Cód. Barras. */
export async function lerPlanilhaTabelaBarras(file: File) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  let erro: Error | null = null;
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome];
    if (!ws) continue;
    try {
      return lerTabelaBarras(
        XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true }),
      );
    } catch (e) {
      erro = e as Error;
    }
  }
  throw erro ?? new Error("A planilha está vazia.");
}

/** Parte separada para poder testar sem arquivo. */
export function lerTabelaBarras(rows: unknown[][]): {
  linhas: LinhaTabelaBarras[];
  ignoradas: number;
} {
  const hi = rows
    .slice(0, 15)
    .findIndex(
      (r) =>
        r.some((c) => chave(c) === "codigo") &&
        r.some((c) => ALIAS.barras.includes(chave(c))),
    );
  if (hi < 0)
    throw new Error('Não encontrei as colunas "Código" e "Cód. Barras" nas primeiras linhas da planilha.');
  const head = rows[hi]!.map(chave);
  const cCodigo = head.indexOf("codigo");
  const cNome = head.findIndex((h) =>
    ["nomedoproduto", "nomeproduto", "produto", "descricao", "nome"].includes(h),
  );
  const cBarras = head.findIndex((h) => ALIAS.barras.includes(h));
  const cInativo = head.indexOf("inativo");
  const sim = (v: unknown) => ["verdadeiro", "sim", "true", "1", "x", "s"].includes(chave(v));
  const linhas: LinhaTabelaBarras[] = [];
  let ignoradas = 0;
  rows.slice(hi + 1).forEach((r, i) => {
    const codigo = String(r[cCodigo] ?? "")
      .trim()
      .replace(/\.0+$/, "");
    const nome = cNome >= 0 ? String(r[cNome] ?? "").trim() : "";
    const barras = cBarras >= 0 ? normalizarGtin(r[cBarras]) : "";
    if (!codigo && !nome && !barras) {
      ignoradas++; // linha em branco
      return;
    }
    if (!nome && !barras) {
      ignoradas++; // só o código, sem nome nem barras: não há o que registrar
      return;
    }
    if (!codigo) {
      ignoradas++; // sem código do produto: não dá para registrar
      return;
    }
    linhas.push({
      linha: hi + i + 2,
      codigo,
      nome,
      inativo: cInativo >= 0 ? sim(r[cInativo]) : false,
      barras,
    });
  });
  return { linhas, ignoradas };
}

export type PreviaTabelaBarras = {
  arquivo: string;
  /** códigos de barras que não existiam em nenhum produto */
  novos: number;
  /** códigos somados a produtos que já tinham pelo menos um código */
  atualizados: number;
  /** linhas cujo código já estava registrado igual */
  jaEstavam: number;
  /** produtos da planilha que não estão no cadastro (o código é salvo mesmo assim) */
  semCadastro: { codigo: string; nome: string }[];
  /** produtos marcados inativos na planilha */
  inativos: number;
  /** produtos que estavam inativos e a planilha marca como ativos */
  reativados: number;
  /** linhas recusadas (motivo) */
  recusados: string[];
  /** linhas em branco ou sem código, ignoradas na leitura */
  ignoradas: number;
  /** fichas resultantes (só as que mudam) */
  fichas: Record<string, DadosFicha>;
  /** lista final de códigos inativos */
  inativosNovos: string[];
};

const cloneFicha = (f?: FichaProduto): DadosFicha => ({
  codigos: (f?.codigos ?? []).map((x) => ({ ...x })),
  conversoes: { ...(f?.conversoes ?? {}) },
  endereco: f?.endereco ?? "",
  maximo: f?.maximo ?? null,
  observacao: f?.observacao ?? "",
});

/**
 * Compara a planilha com o que já existe. Nada é apagado: códigos novos são
 * ACRESCENTADOS à ficha do produto. Produtos fora do cadastro têm o código
 * salvo mesmo assim (aparecem como "sem cadastro" na aba, até alguém
 * cadastrar o produto). A coluna Estoque não é usada.
 */
export function previaTabelaBarras(
  arquivo: string,
  linhas: LinhaTabelaBarras[],
  ignoradas: number,
  produtos: Record<string, { nome: string }>,
  atuais: Record<string, FichaProduto>,
  inativosAtuais: string[],
): PreviaTabelaBarras {
  const out: PreviaTabelaBarras = {
    arquivo,
    novos: 0,
    atualizados: 0,
    jaEstavam: 0,
    semCadastro: [],
    inativos: 0,
    reativados: 0,
    recusados: [],
    ignoradas,
    fichas: {},
    inativosNovos: [...inativosAtuais],
  };
  const dono = new Map<string, string>();
  for (const [cod, f] of Object.entries(atuais))
    for (const c of f.codigos) dono.set(c.codigo, cod);
  const semCadastroVistos = new Set<string>();

  for (const l of linhas) {
    // Inativo: marca (ou mantém) e registra o código do mesmo jeito
    if (l.inativo) {
      out.inativos++;
      if (!out.inativosNovos.includes(l.codigo)) out.inativosNovos.push(l.codigo);
    } else if (out.inativosNovos.includes(l.codigo)) {
      out.inativosNovos = out.inativosNovos.filter((c) => c !== l.codigo);
      out.reativados++;
    }
    if (!produtos[l.codigo] && !semCadastroVistos.has(l.codigo)) {
      semCadastroVistos.add(l.codigo);
      out.semCadastro.push({ codigo: l.codigo, nome: l.nome });
    }
    if (!l.barras) {
      out.recusados.push(`Linha ${l.linha}: produto ${l.codigo} sem código de barras`);
      continue;
    }
    if (!codigoAceito(l.barras)) {
      out.recusados.push(
        `Linha ${l.linha}: código de barras "${l.barras}" inválido (só números, 6 a 14 dígitos)`,
      );
      continue;
    }
    if (dono.has(l.barras) && dono.get(l.barras) !== l.codigo) {
      out.recusados.push(
        `Linha ${l.linha}: código ${l.barras} já pertence ao produto ${dono.get(l.barras)}`,
      );
      continue;
    }
    const tinhaCodigo = (atuais[l.codigo]?.codigos.length ?? 0) > 0;
    const base = out.fichas[l.codigo] ?? cloneFicha(atuais[l.codigo]);
    if (base.codigos.some((x) => x.codigo === l.barras)) {
      out.jaEstavam++;
      continue;
    }
    // A planilha não diz a embalagem: deduz pelo formato (14 dígitos com 9 = FD-E,
    // 13 dígitos = UN); sem dedução, vale UN. O usuário corrige na aba, se precisar.
    const unid = deduzirUnid(l.barras) || "UN";
    base.codigos.push({
      codigo: l.barras,
      unid,
      fator: fatorPadrao(unid) ?? (unid === "UN" ? 1 : null),
    });
    out.fichas[l.codigo] = base;
    dono.set(l.barras, l.codigo);
    if (tinhaCodigo) out.atualizados++;
    else out.novos++;
  }
  return out;
}

/** Grava a prévia: junta os códigos às fichas, atualiza os inativos e registra no histórico de importações. */
export function aplicarTabelaBarras(p: PreviaTabelaBarras) {
  const quando = new Date().toISOString();
  const quem = getState().rules.usuario || "Auxiliar de Logística";
  setState((s) => {
    const fichas = { ...s.fichas };
    for (const [cod, d] of Object.entries(p.fichas)) {
      const atual = fichas[cod] ?? vazia();
      const novos = d.codigos.filter((c) => !atual.codigos.some((x) => x.codigo === c.codigo));
      fichas[cod] = {
        ...atual,
        ...d,
        atualizadoEm: quando,
        historico: [
          ...atual.historico,
          {
            data: quando,
            usuario: quem,
            acao: `Importado da planilha ${p.arquivo} · ${novos.map((c) => `+ código ${c.codigo} (${c.unid})`).join(" · ")}`,
          },
        ],
      };
    }
    return {
      ...s,
      fichas,
      inativos: p.inativosNovos,
      importacoes: [
        {
          id: crypto.randomUUID(),
          arquivo: p.arquivo,
          data: quando,
          usuario: quem,
          tipo: "Códigos de barras (Tabela de Produtos)",
          registros: p.novos + p.atualizados + p.jaEstavam,
          novos: p.novos,
          atualizados: p.atualizados,
          ignorados: p.recusados.length,
          erros: p.recusados,
        },
        ...s.importacoes,
      ],
    };
  });
}

/* ----------------------------- Planilha modelo ----------------------------- */

/**
 * Modelo no formato da aba "Código de Barras" do Cronos: uma linha por
 * código. Produtos sem código aparecem com uma linha em branco.
 */
export function baixarModeloGtin(
  produtos: { codigo: string; nome: string; unidade?: string | undefined }[],
) {
  const { fichas } = getState();
  const cab = [
    "Código",
    "Produto",
    "Código de Barras",
    "Unid",
    "Quantas UN contém",
    "Endereço",
    "Estoque máximo",
  ];
  const linhas: (string | number)[][] = [];
  for (const p of produtos) {
    const f = fichas[p.codigo];
    const cods = f?.codigos.length ? f.codigos : [{ codigo: "", unid: "", fator: null }];
    cods.forEach((c, i) =>
      linhas.push([
        p.codigo,
        p.nome,
        c.codigo,
        c.unid,
        c.fator ?? "",
        i === 0 ? (f?.endereco ?? "") : "",
        i === 0 ? (f?.maximo ?? "") : "",
      ]),
    );
  }
  const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
  ws["!cols"] = [10, 40, 18, 8, 16, 22, 14].map((wch) => ({ wch }));
  // Código de barras como texto, para o Excel não transformar em 7,89E+12
  linhas.forEach((_, i) => {
    const ref = XLSX.utils.encode_cell({ r: i + 1, c: 2 });
    if (ws[ref]) ws[ref].t = "s";
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Códigos de barras");
  XLSX.writeFile(wb, `modelo-codigos-de-barras-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
