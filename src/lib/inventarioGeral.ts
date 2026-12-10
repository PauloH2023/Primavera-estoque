/**
 * "Inventário do Estoque – Geral" do Cronos (PDF).
 * Soma TODAS as filiais (RN, PE…), por isso NÃO é usado como saldo.
 * Serve para: (1) preço de venda (Tabela) de cada produto e
 * (2) lista dos produtos ativos do catálogo (quem não aparece pode estar descontinuado).
 */
import { linhasPdf } from "./analise/leitura";
import { getState, setState, type State } from "./store";

export type ItemGeral = {
  codigo: string;
  nome: string;
  unidade: string;
  grupo: string;
  preco: number | null;
  saldoGeral: number;
  valorGeral: number | null;
};

const dinheiro = /^\d{1,3}(?:\.\d{3})*,\d{2}$/;
const inteiro = /^\d{1,3}(?:\.\d{3})*$/;
const n = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

/** Lê as linhas do PDF (já extraídas) e devolve os produtos com preço. */
export function lerLinhasGeral(linhas: string[]) {
  const texto = linhas.slice(0, 6).join(" ");
  if (!/Invent[aá]rio do Estoque\s*-\s*Geral/i.test(texto))
    throw new Error('Este PDF não é o "Inventário do Estoque – Geral" do Cronos.');
  const emissao = texto.match(/Emiss[aã]o:\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1] ?? null;
  const itens: ItemGeral[] = [];
  let grupo = "";
  let pendente = ""; // linha de produto quebrada em duas
  for (const bruta of linhas) {
    const l = (pendente ? `${pendente}   ${bruta}` : bruta).trim();
    pendente = "";
    const g = l.match(/^(\d{2}\.\d{2}\s*-\s*\D.*)$/);
    if (g && !/registros/.test(l)) {
      grupo = g[1]!.replace(/\s+/g, " ").trim();
      continue;
    }
    const t = l.split(/\s{3,}/);
    if (!/^\d+$/.test(t[0] ?? "") || t.length < 3) continue;
    const ip = t.findIndex((x, i) => i >= 2 && dinheiro.test(x));
    if (ip < 0) {
      pendente = l; // nome comprido: o resto veio na linha de baixo
      continue;
    }
    let nome = (t[1] ?? "").trim();
    let unidade = "UN";
    const u = (t[2] ?? "").trim();
    if (/^(UN|KG|CX|PCT|PC|FD|LT|L|ML|SC|DP)$/i.test(u)) unidade = u.toUpperCase();
    else {
      const m = nome.match(/^(.*?)(UN|KG|CX|PCT)$/);
      if (m) {
        nome = m[1]!.trim();
        unidade = m[2]!;
      }
    }
    const depois = t.slice(ip + 1);
    const saldoGeral = depois[0] && inteiro.test(depois[0]) ? n(depois[0]) : 0;
    const fin = depois.find((x) => dinheiro.test(x));
    itens.push({
      codigo: t[0]!,
      nome: nome.replace(/\s+/g, " "),
      unidade,
      grupo,
      preco: n(t[ip]!),
      saldoGeral,
      valorGeral: fin ? n(fin) : null,
    });
  }
  if (!itens.length) throw new Error("Nenhum produto reconhecido no Inventário Geral.");
  return { emissao, itens };
}

export async function lerPdfGeral(file: File) {
  return lerLinhasGeral(await linhasPdf(file));
}

/** O que muda: preços novos/alterados, ativos que sumiram do Geral, novos no Geral. */
export function previaGeral(
  itens: ItemGeral[],
  s: Pick<State, "produtos" | "precos" | "descontinuados">,
) {
  const geral = new Map(itens.map((i) => [i.codigo, i]));
  const precos = itens
    .filter((i) => i.preco != null)
    .map((i) => ({
      codigo: i.codigo,
      nome: i.nome,
      antes: s.precos[i.codigo] ?? s.produtos[i.codigo]?.preco ?? null,
      depois: i.preco!,
    }));
  const mudaPreco = precos.filter((p) => p.antes !== p.depois);
  const foraDoGeral = Object.values(s.produtos)
    .filter((p) => !geral.has(p.codigo))
    .map((p) => ({ codigo: p.codigo, nome: p.nome, grupo: p.categoria }));
  const novos = itens.filter((i) => !s.produtos[i.codigo] && !s.descontinuados.includes(i.codigo));
  return { precos, mudaPreco, foraDoGeral, novos };
}

/** Grava os preços e, se escolhido, marca como descontinuados os que não estão no Geral. */
export function aplicarGeral(itens: ItemGeral[], descontinuar: string[]) {
  const novos: Record<string, number> = {};
  for (const i of itens) if (i.preco != null) novos[i.codigo] = i.preco;
  setState((s) => ({
    ...s,
    precos: { ...s.precos, ...novos },
    // preço novo vale também para quem já tinha preço
    produtos: Object.fromEntries(
      Object.entries(s.produtos).map(([c, p]) => [
        c,
        novos[c] != null ? { ...p, preco: novos[c] } : p,
      ]),
    ),
    descontinuados: [...new Set([...s.descontinuados, ...descontinuar])],
  }));
  return {
    precos: Object.keys(novos).length,
    descontinuados: descontinuar.length,
    estado: getState(),
  };
}
