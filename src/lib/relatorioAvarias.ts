/**
 * ============================================================================
 * PRIMAVERA Estoque — relatorioAvarias.ts
 * ----------------------------------------------------------------------------
 * Relatório de avarias por período (PDF), no padrão Primavera:
 *   - cabeçalho com período, emissão e responsável;
 *   - resumo: avarias, lacres (pendentes/conferidos/violados), valor estimado;
 *   - totais por origem e por motorista;
 *   - lista detalhada (nº, data, lacres, NF, cliente, produtos, valor, situação).
 * Canceladas aparecem na lista, mas ficam fora dos totais.
 * ============================================================================
 */
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { limpar } from "./analise/pdf";
import { statusLabel, valorEstimado } from "./ocorrencias";
import type { Ocorrencia, State } from "./store";

const VINHO: [number, number, number] = [92, 26, 34];
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/** Avarias do período (datas AAAA-MM-DD, inclusive), pela data da ocorrência. */
export function avariasDoPeriodo(s: State, de: string, ate: string): Ocorrencia[] {
  const ini = new Date(`${de}T00:00:00`).getTime();
  const fim = new Date(`${ate}T23:59:59`).getTime();
  return s.ocorrencias
    .filter((o) => o.tipo === "avaria")
    .filter((o) => {
      const t = new Date(o.data).getTime();
      return t >= ini && t <= fim;
    })
    .sort((a, b) => a.data.localeCompare(b.data));
}

/** Números do resumo (sem as canceladas). */
export function resumoAvarias(lista: Ocorrencia[]) {
  const validas = lista.filter((o) => o.status !== "cancelada");
  const lacres = validas.flatMap((o) => o.lacres);
  const agrupar = (chave: (o: Ocorrencia) => string) => {
    const m = new Map<string, { qtd: number; valor: number }>();
    for (const o of validas) {
      const k = chave(o) || "(não informado)";
      const x = m.get(k) ?? { qtd: 0, valor: 0 };
      m.set(k, { qtd: x.qtd + 1, valor: x.valor + valorEstimado(o) });
    }
    return [...m.entries()].sort((a, b) => b[1].valor - a[1].valor || b[1].qtd - a[1].qtd);
  };
  return {
    avarias: validas.length,
    canceladas: lista.length - validas.length,
    abertas: validas.filter((o) => o.status !== "concluida").length,
    lacres: lacres.length,
    pendentes: lacres.filter((l) => l.situacao === "pendente").length,
    conferidos: lacres.filter((l) => l.situacao === "conferido").length,
    violados: lacres.filter((l) => l.situacao === "violado").length,
    valor: +validas.reduce((t, o) => t + valorEstimado(o), 0).toFixed(2),
    porOrigem: agrupar((o) => o.origem),
    porMotorista: agrupar((o) => o.motorista),
  };
}

export function montarRelatorioAvarias(s: State, de: string, ate: string) {
  const lista = avariasDoPeriodo(s, de, ate);
  const r = resumoAvarias(lista);
  const resp = s.rules.usuario || "Auxiliar de Logística";
  const periodo = `${dataBr(`${de}T12:00:00`)} a ${dataBr(`${ate}T12:00:00`)}`;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const cabecalho = () => {
    doc.setFillColor(...VINHO);
    doc.rect(0, 0, w, 14, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("RELATÓRIO DE AVARIAS — PRIMAVERA ESTOQUE", 10, 9);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(limpar(`Período: ${periodo} · Responsável: ${resp}`), w - 10, 9, { align: "right" });
    doc.setTextColor(0, 0, 0);
  };
  const fimTabela = () =>
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 30;

  cabecalho();
  doc.setFontSize(9);
  doc.text(
    limpar(
      `Emitido em ${new Date().toLocaleString("pt-BR")} · Valores ESTIMADOS (não são prejuízo definitivo até a análise terminar) · Canceladas fora dos totais.`,
    ),
    10,
    21,
  );

  autoTable(doc, {
    startY: 25,
    head: [
      [
        "Avarias",
        "Em aberto",
        "Canceladas",
        "Lacres",
        "Pendentes",
        "Conferidos",
        "Violados",
        "Valor estimado",
      ],
    ],
    body: [
      [
        r.avarias,
        r.abertas,
        r.canceladas,
        r.lacres,
        r.pendentes,
        r.conferidos,
        r.violados,
        reais(r.valor),
      ],
    ],
    headStyles: { fillColor: VINHO },
    styles: { fontSize: 9, halign: "center" },
    margin: { top: 18, left: 10, right: 10 },
  });

  const grupo = (titulo: string, dados: [string, { qtd: number; valor: number }][], x: number) =>
    autoTable(doc, {
      startY: fimTabela() + 6,
      head: [[titulo, "Avarias", "Valor estimado"]],
      body: dados.length
        ? dados.map(([k, v]) => [limpar(k), v.qtd, reais(v.valor)])
        : [["Nenhuma", "", ""]],
      ...(dados.length
        ? {
            foot: [
              [
                "Total",
                dados.reduce((t, [, v]) => t + v.qtd, 0),
                reais(dados.reduce((t, [, v]) => t + v.valor, 0)),
              ],
            ],
          }
        : {}),
      headStyles: { fillColor: VINHO },
      footStyles: { fillColor: VINHO, textColor: 255, fontStyle: "bold" },
      styles: { fontSize: 8 },
      margin: { top: 18, left: x, right: 10 },
      tableWidth: 130,
    });
  const yGrupos = fimTabela();
  grupo("Por origem", r.porOrigem, 10);
  const yOrigem = fimTabela();
  (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY = yGrupos;
  grupo("Por motorista", r.porMotorista, 150);
  const yDepois = Math.max(yOrigem, fimTabela());

  autoTable(doc, {
    startY: yDepois + 8,
    head: [
      [
        "Nº",
        "Data",
        "Lacre(s)",
        "NF",
        "Cliente",
        "Motorista / rota",
        "Produtos",
        "Origem / tipo",
        "Valor",
        "Situação",
      ],
    ],
    body: lista.length
      ? lista.map((o) => [
          o.numero,
          dataBr(o.data),
          limpar(
            o.lacres
              .map(
                (l) =>
                  `${l.numero} (${l.situacao === "pendente" ? "pend." : l.situacao === "conferido" ? "conf." : "VIOLADO"})`,
              )
              .join(", ") || "-",
          ),
          o.nf,
          limpar(o.clienteNome),
          limpar(`${o.motorista} / ${o.rota}`),
          limpar(
            o.itens
              .map((i) => `${i.nome}: ${i.quantidade.toLocaleString("pt-BR")} ${i.unidade}`)
              .join("; "),
          ),
          limpar(`${o.origem} / ${o.classificacao}`),
          reais(valorEstimado(o)),
          limpar(statusLabel[o.status]),
        ])
      : [["Nenhuma avaria no período", "", "", "", "", "", "", "", "", ""]],
    headStyles: { fillColor: VINHO },
    // Rodapé com o valor total do período. A lista mostra também as
    // canceladas, mas o total é só das válidas — o cabeçalho do relatório
    // já diz "Canceladas fora dos totais".
    ...(lista.length ? { foot: [["Total", "", "", "", "", "", "", "", reais(r.valor), ""]] } : {}),
    footStyles: { fillColor: VINHO, textColor: 255, fontStyle: "bold", fontSize: 7 },
    styles: { fontSize: 7, cellPadding: 1.4 },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 17 },
      8: { cellWidth: 20, halign: "right" },
      9: { cellWidth: 20 },
    },
    margin: { top: 18, left: 10, right: 10 },
    willDrawPage: cabecalho,
  });

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(110, 110, 110);
    doc.text(
      limpar(`Gerado pelo Primavera Estoque em ${new Date().toLocaleString("pt-BR")}`),
      10,
      h - 6,
    );
    doc.text(`Página ${i} de ${n}`, w - 10, h - 6, { align: "right" });
  }
  return doc;
}

export function baixarRelatorioAvarias(s: State, de: string, ate: string) {
  montarRelatorioAvarias(s, de, ate).save(`relatorio-avarias-${de}-a-${ate}.pdf`);
}
