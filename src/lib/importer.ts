import * as XLSX from "xlsx";
import type { Product, State } from "./store";

export type Field =
  "codigo" | "nome" | "saldo" | "minimo" | "unidade" | "consumo" | "categoria" | "preco";

export const FIELDS: { key: Field; label: string; required: boolean; aliases: string[] }[] = [
  {
    key: "codigo",
    label: "Código do produto",
    required: true,
    aliases: ["codigo", "codproduto", "codigoproduto", "codprod", "cod", "sku", "referencia"],
  },
  {
    key: "nome",
    label: "Nome do produto",
    required: true,
    aliases: [
      "produto",
      "nomeproduto",
      "nomedoproduto",
      "descricao",
      "descricaoproduto",
      "descricaodoproduto",
      "nome",
      "item",
    ],
  },
  {
    key: "saldo",
    label: "Estoque atual",
    required: true,
    aliases: ["saldo", "estoqueatual", "quantidade", "qtd", "qtde", "saldoatual", "estoque"],
  },
  {
    key: "minimo",
    label: "Estoque mínimo",
    required: false,
    aliases: ["estoqueminimo", "minimo", "estoquemin", "estmin", "qtdminima"],
  },
  {
    key: "unidade",
    label: "Unidade",
    required: false,
    aliases: ["unidade", "un", "und", "um", "unidademedida"],
  },
  {
    key: "consumo",
    label: "Consumo médio diário",
    required: false,
    aliases: ["consumomedio", "consumomediodiario", "consumodiario", "mediadiaria", "consumo"],
  },
  {
    key: "categoria",
    label: "Categoria",
    required: false,
    aliases: ["categoria", "grupo", "familia", "subgrupo"],
  },
  {
    key: "preco",
    label: "Preço de venda",
    required: false,
    aliases: [
      "precovenda",
      "precodevenda",
      "preco",
      "tabela2026",
      "tabela2027",
      "tabela",
      "valorunitario",
    ],
  },
];

export const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export type Parsed = { fileName: string; headers: string[]; rows: unknown[][]; headerRow: number };

export async function parseFile(file: File): Promise<Parsed> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0] ?? ""];
  if (!ws) throw new Error("Nenhuma planilha encontrada no arquivo.");
  const all = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
  const aliases = new Set(FIELDS.flatMap((f) => f.aliases));
  let headerRow = 0;
  let best = -1;
  all.slice(0, 15).forEach((r, i) => {
    const hits = r.filter((c) => aliases.has(norm(c))).length;
    if (hits > best) {
      best = hits;
      headerRow = i;
    }
  });
  const headers = (all[headerRow] ?? []).map((h, i) => String(h || `Coluna ${i + 1}`));
  const rows = all.slice(headerRow + 1).filter((r) => r.some((c) => String(c).trim() !== ""));
  return { fileName: file.name, headers, rows, headerRow };
}

export function autoMap(headers: string[]): Record<Field, number> {
  const m = {} as Record<Field, number>;
  const used = new Set<number>();
  for (const f of FIELDS) {
    let idx = -1;
    for (const a of f.aliases) {
      idx = headers.findIndex((h, i) => !used.has(i) && norm(h) === a);
      if (idx >= 0) break;
    }
    if (idx >= 0) used.add(idx);
    m[f.key] = idx;
  }
  return m;
}

export function parseNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v ?? "")
    .trim()
    .replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export type Issue = { linha: number; problema: string };
export type Validation = {
  validos: Product[];
  issues: Issue[];
  invalidRows: number;
  avisos: Issue[];
};

export function validate(p: Parsed, m: Record<Field, number>, state: State): Validation {
  const issues: Issue[] = [];
  const avisos: Issue[] = [];
  const validos: Product[] = [];
  const seen = new Map<string, number>();
  const bad = new Set<number>();
  const get = (r: unknown[], f: Field) => (m[f] >= 0 ? r[m[f]] : "");
  // Planilha do Cronos traz "Status Produto": produto Inativo fica de fora (aviso, não erro)
  const colStatus = p.headers.findIndex((h) =>
    ["statusproduto", "status", "situacao"].includes(norm(h)),
  );
  let inativos = 0;
  // ...e "Tipo do Produto": só Mercadoria entra (consumo, matéria-prima, serviço e imobilizado ficam fora)
  const colTipo = p.headers.findIndex((h) => ["tipodoproduto", "tipoproduto"].includes(norm(h)));
  let naoMercadoria = 0;

  p.rows.forEach((r, i) => {
    const linha = p.headerRow + i + 2;
    if (colStatus >= 0 && norm(r[colStatus]).startsWith("inativ")) {
      inativos++;
      return;
    }
    if (colTipo >= 0 && /consumo|materia|servico|imobiliz/.test(norm(r[colTipo]))) {
      naoMercadoria++;
      return;
    }
    const codigo = String(get(r, "codigo") ?? "").trim();
    const nome = String(get(r, "nome") ?? "").trim();
    const saldoRaw = get(r, "saldo");
    // Estoque vazio = 0 (o Cronos deixa em branco quando não há saldo)
    const saldoVazio = String(saldoRaw ?? "").trim() === "";
    const saldo = saldoVazio ? 0 : parseNum(saldoRaw);
    const minRaw = get(r, "minimo");
    const minimo = parseNum(minRaw);
    const consRaw = get(r, "consumo");
    const consumo = parseNum(consRaw);
    const precoRaw = get(r, "preco");
    const preco = parseNum(precoRaw);
    if (String(precoRaw ?? "").trim() && preco == null)
      avisos.push({ linha, problema: `Preço inválido ("${String(precoRaw)}") — ficou sem preço` });
    const unidade = String(get(r, "unidade") ?? "")
      .trim()
      .toUpperCase();
    const err = (t: string) => {
      issues.push({ linha, problema: t });
      bad.add(linha);
    };

    if (!codigo) err("Produto sem código");
    if (!nome) err("Produto sem nome");
    if (saldo == null) err(`Quantidade inválida ("${String(saldoRaw)}")`);
    if (String(minRaw).trim() && minimo == null)
      err(`Estoque mínimo inválido ("${String(minRaw)}")`);
    if (String(consRaw).trim() && consumo == null)
      err(`Consumo médio inválido ("${String(consRaw)}")`);
    if (codigo && seen.has(codigo))
      err(`Código ${codigo} duplicado (já aparece na linha ${seen.get(codigo)})`);
    if (codigo && !seen.has(codigo)) seen.set(codigo, linha);

    const prev = state.produtos[codigo];
    if (prev && unidade && prev.unidade && prev.unidade !== unidade)
      avisos.push({
        linha,
        problema: `Unidade mudou de ${prev.unidade} para ${unidade} no produto ${codigo}`,
      });

    if (!bad.has(linha))
      validos.push({
        codigo,
        nome,
        saldo: saldo!,
        minimo,
        consumo: consumo ?? prev?.consumo ?? null,
        unidade: unidade || prev?.unidade || "UND",
        categoria: String(get(r, "categoria") ?? "").trim() || prev?.categoria || "",
        preco: preco ?? prev?.preco ?? null,
      });
  });
  if (naoMercadoria)
    avisos.unshift({
      linha: 0,
      problema: `${naoMercadoria} item(ns) de consumo, matéria-prima, serviço ou imobilizado ficaram de fora`,
    });
  if (inativos)
    avisos.unshift({ linha: 0, problema: `${inativos} produto(s) inativo(s) ignorado(s)` });
  const vazios = p.rows.filter(
    (r) => m.saldo >= 0 && String(r[m.saldo] ?? "").trim() === "",
  ).length;
  if (vazios)
    avisos.unshift({
      linha: 0,
      problema: `${vazios} linha(s) com estoque em branco entraram como 0`,
    });
  return { validos, issues, invalidRows: bad.size, avisos };
}
