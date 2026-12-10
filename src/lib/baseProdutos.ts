/**
 * ============================================================================
 * Base de produtos do Cronos (planilha "Grid de Produto")
 * ----------------------------------------------------------------------------
 * Colunas usadas: Código · Nome do Produto · Grupo · Unidade · Estoque ·
 * Tabela 2026 (preço) · Cód. Barras · Tipo do Produto.
 *
 * O que faz:
 *  - JUNTA ao cadastro de produtos (nunca apaga nada);
 *  - produto que já existe: atualiza nome, unidade, grupo e preço — o SALDO
 *    continua o do relatório do dia (Inventário), não é trocado;
 *  - produto novo: entra com o estoque que o Cronos mostra na planilha;
 *  - o código de barras vai para a ficha do produto (bipar acha o produto);
 *  - só entra "Mercadoria" (matéria-prima, consumo, serviço e imobilizado
 *    ficam de fora). KG continua excluído pela regra única (elegivel.ts).
 * ============================================================================
 */
import * as XLSX from "xlsx";
import { norm, parseNum } from "./importer";
import { getState, setState, type FichaProduto, type Product } from "./store";
import { normalizarGtin } from "./fichas";

export type PreviaBase = {
  arquivo: string;
  novos: Product[];
  atualizados: Product[];
  barras: Record<string, string>;
  fora: number;
  recusados: string[];
};

const ACHAR = {
  codigo: ["codigo", "codproduto", "cod"],
  nome: ["nomedoproduto", "nomeproduto", "produto", "descricao", "nome"],
  grupo: ["grupo", "categoria"],
  unidade: ["unidade", "un", "und"],
  estoque: ["estoque", "saldo", "estoqueatual"],
  preco: ["tabela2026", "tabela2027", "tabela", "preco", "precovenda"],
  barras: ["codbarras", "codigodebarras", "gtin", "ean"],
  tipo: ["tipodoproduto", "tipoproduto", "tipo"],
};

export function previaBase(arquivo: string, rows: unknown[][]): PreviaBase {
  const hi = rows.slice(0, 15).findIndex((r) => r.some((c) => norm(c) === "nomedoproduto" || norm(c) === "codigo"));
  if (hi < 0) throw new Error('Não encontrei as colunas "Código" e "Nome do Produto".');
  const head = rows[hi]!.map(norm);
  const col = (k: keyof typeof ACHAR) => {
    for (const a of ACHAR[k]) {
      const i = head.indexOf(a);
      if (i >= 0) return i;
    }
    return -1;
  };
  const c = Object.fromEntries(Object.keys(ACHAR).map((k) => [k, col(k as keyof typeof ACHAR)])) as Record<
    keyof typeof ACHAR,
    number
  >;
  if (c.codigo < 0 || c.nome < 0) throw new Error('Faltam as colunas "Código" ou "Nome do Produto".');
  const atuais = getState().produtos;
  const out: PreviaBase = { arquivo, novos: [], atualizados: [], barras: {}, fora: 0, recusados: [] };
  const vistos = new Set<string>();
  rows.slice(hi + 1).forEach((r, i) => {
    const codigo = String(r[c.codigo] ?? "").trim().replace(/\.0+$/, "");
    const nome = String(r[c.nome] ?? "").trim();
    if (!codigo && !nome) return;
    const linha = hi + i + 2;
    if (!codigo || !nome) return void out.recusados.push(`Linha ${linha}: falta código ou nome`);
    if (vistos.has(codigo)) return void out.recusados.push(`Linha ${linha}: código ${codigo} repetido`);
    vistos.add(codigo);
    const tipo = c.tipo >= 0 ? norm(r[c.tipo]) : "mercadoria";
    if (tipo && tipo !== "mercadoria") return void out.fora++;
    const unidade = c.unidade >= 0 ? String(r[c.unidade] ?? "").trim().toUpperCase() : "";
    const categoria = c.grupo >= 0 ? String(r[c.grupo] ?? "").trim() : "";
    const preco = c.preco >= 0 ? parseNum(r[c.preco]) : null;
    const gtin = c.barras >= 0 ? normalizarGtin(r[c.barras]) : "";
    if (gtin.length >= 6) out.barras[codigo] = gtin;
    const atual = atuais[codigo];
    if (atual) {
      out.atualizados.push({
        ...atual,
        nome,
        unidade: unidade || atual.unidade,
        categoria: categoria || atual.categoria,
        preco: preco ?? atual.preco ?? null,
      });
    } else {
      const saldo = c.estoque >= 0 ? parseNum(r[c.estoque]) : null;
      out.novos.push({
        codigo,
        nome,
        unidade,
        categoria,
        saldo: saldo ?? 0,
        minimo: null,
        consumo: null,
        preco,
      });
    }
  });
  return out;
}

export async function lerBaseProdutos(file: File): Promise<PreviaBase> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  let erro: Error | null = null;
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome];
    if (!ws) continue;
    try {
      return previaBase(file.name, XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true }));
    } catch (e) {
      erro = e as Error;
    }
  }
  throw erro ?? new Error("A planilha está vazia.");
}

/** Grava a base: junta produtos e códigos de barras, registra no histórico de importações. */
export function aplicarBase(p: PreviaBase) {
  const quando = new Date().toISOString();
  const quem = getState().rules.usuario || "Auxiliar de Logística";
  setState((s) => {
    const produtos = { ...s.produtos };
    for (const x of [...p.atualizados, ...p.novos]) produtos[x.codigo] = x;
    const fichas = { ...s.fichas };
    const donos = new Map<string, string>();
    for (const [cod, f] of Object.entries(fichas)) for (const b of f.codigos) donos.set(b.codigo, cod);
    for (const [cod, gtin] of Object.entries(p.barras)) {
      if (donos.has(gtin)) continue; // já cadastrado (neste ou em outro produto): não mexe
      const f: FichaProduto = fichas[cod] ?? {
        codigos: [],
        conversoes: {},
        endereco: "",
        maximo: null,
        observacao: "",
        atualizadoEm: "",
        historico: [],
      };
      fichas[cod] = {
        ...f,
        codigos: [...f.codigos, { codigo: gtin, unid: "UN", fator: 1 }],
        atualizadoEm: quando,
        historico: [...f.historico, { data: quando, usuario: quem, acao: `Código de barras ${gtin} (base de produtos)` }],
      };
      donos.set(gtin, cod);
    }
    const precos = { ...s.precos };
    for (const x of [...p.atualizados, ...p.novos]) if (x.preco != null) precos[x.codigo] = x.preco;
    return {
      ...s,
      produtos,
      fichas,
      precos,
      importacoes: [
        {
          id: crypto.randomUUID(),
          arquivo: p.arquivo,
          data: quando,
          usuario: quem,
          tipo: "Base de produtos (Grid Cronos)",
          registros: p.novos.length + p.atualizados.length,
          novos: p.novos.length,
          atualizados: p.atualizados.length,
          ignorados: p.fora + p.recusados.length,
          erros: p.recusados,
        },
        ...s.importacoes,
      ],
    };
  });
}
