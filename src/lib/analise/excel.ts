/**
 * ============================================================================
 * Exportação da Análise Diária para Excel
 * ----------------------------------------------------------------------------
 * Gera um .xlsx com:
 *   • aba "Cabeçalho" (data, filial, período, relatórios usados)
 *   • uma aba por pergunta (1 a 15), com textos no topo e as tabelas abaixo
 *   • aba "Produtos" com todos os dados cruzados de cada produto
 *   • aba "WhatsApp" com o resumo pronto
 * Os emojis viram texto para abrir bem em qualquer Excel.
 * ============================================================================
 */
import * as XLSX from "xlsx";
import type { Analise } from "./motor";
import { limpar } from "./pdf";

/** Nome de aba válido no Excel: até 31 caracteres, sem : \ / ? * [ ] */
function nomeAba(n: number, titulo: string, usados: Set<string>) {
  let nome = `${String(n).padStart(2, "0")} ${titulo}`
    .replace(/[:\\/?*[\]]/g, " ")
    .slice(0, 31)
    .trim();
  let k = 2;
  while (usados.has(nome)) nome = `${nome.slice(0, 28)} ${k++}`;
  usados.add(nome);
  return nome;
}

export function montarExcel(a: Analise) {
  const wb = XLSX.utils.book_new();
  const usados = new Set<string>();

  // Cabeçalho
  const cab = [
    ["RESPOSTAS TAREFAS — CONTROLE DIÁRIO DE ESTOQUE"],
    ["Empresa", "Produtos Primavera — RN / Vendas"],
    ["Data de referência", a.cab.data],
    ["Filial", a.cab.filial],
    ["Período analisado", a.cab.periodo],
    [],
    ["Relatórios utilizados"],
    ...a.cab.relatorios.map((r) => ["", r]),
  ];
  const wsCab = XLSX.utils.aoa_to_sheet(cab);
  wsCab["!cols"] = [{ wch: 22 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(wb, wsCab, "Cabeçalho");
  usados.add("Cabeçalho");

  // Uma aba por pergunta
  for (const s of a.secoes) {
    const linhas: (string | number)[][] = [
      [`${s.n}. ${s.titulo}`],
      ...s.textos.map((t) => [limpar(t)]),
      [],
    ];
    let largura = 1;
    for (const t of s.tabelas) {
      if (t.titulo) linhas.push([limpar(t.titulo)]);
      if (!t.linhas.length) {
        linhas.push([t.vazio ?? "Nenhum produto identificado nos dados disponíveis."], []);
        continue;
      }
      linhas.push(t.colunas);
      largura = Math.max(largura, t.colunas.length);
      for (const l of t.linhas) linhas.push(l.celulas.map((c) => limpar(c)));
      linhas.push([]);
    }
    for (const n of s.notas) linhas.push([`Obs.: ${limpar(n)}`]);
    const ws = XLSX.utils.aoa_to_sheet(linhas);
    ws["!cols"] = Array.from({ length: largura }, (_, i) => ({
      wch: i === 0 ? 12 : i === 1 ? 38 : 18,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      nomeAba(s.n, s.titulo.replace(/ e cruzamento.*$/, ""), usados),
    );
  }

  // Todos os produtos, com os dados cruzados (útil para filtrar no Excel)
  const prod = a.produtos.map((p) => ({
    Código: p.codigo,
    Produto: p.nome,
    UN: p.unidade,
    Grupo: p.grupo,
    "Saldo sistêmico": p.saldo,
    "Fonte do saldo": p.fonteSaldo,
    "Físico contado": p.fisico ?? "",
    Divergência: p.divergencia ?? "",
    "Divergência %": p.divPct != null ? +p.divPct.toFixed(2) : "",
    "Estoque mínimo": p.minimo ?? "",
    "Origem do mínimo": p.fonteMinimo,
    "Qtd vendida/saída": p.qtdConsumida ?? "",
    "Consumo médio/dia": p.consumoDia != null ? +p.consumoDia.toFixed(2) : "",
    "Cobertura (dias)": p.cobertura != null ? +p.cobertura.toFixed(1) : "",
    "Classe ABC": p.classe ?? "",
    "Fonte da classe": p.fonteClasse,
    Risco: p.risco ?? "",
    Prioridade: p.matriz,
    Motivos: limpar(p.motivos.join("; ")),
    "Ação recomendada": p.acao,
  }));
  const wsP = XLSX.utils.json_to_sheet(prod);
  wsP["!cols"] = [
    { wch: 8 },
    { wch: 40 },
    { wch: 5 },
    { wch: 22 },
    ...Array.from({ length: 16 }, () => ({ wch: 16 })),
  ];
  wsP["!autofilter"] = {
    ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: prod.length, c: 19 } }),
  };
  XLSX.utils.book_append_sheet(wb, wsP, "Produtos");

  const wsW = XLSX.utils.aoa_to_sheet(
    a.whatsapp.split("\n").map((l) => [limpar(l.replace(/\*/g, ""))]),
  );
  wsW["!cols"] = [{ wch: 100 }];
  XLSX.utils.book_append_sheet(wb, wsW, "WhatsApp");
  return wb;
}

/** Monta e baixa o Excel. */
export function gerarExcel(a: Analise) {
  const nome = `RESPOSTAS-TAREFAS-${a.cab.data.replace(/\//g, "-")}.xlsx`;
  XLSX.writeFile(montarExcel(a), nome);
  return nome;
}
