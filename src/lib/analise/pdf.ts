/**
 * ============================================================================
 * Geração dos PDFs da Análise Diária
 * ----------------------------------------------------------------------------
 *   gerarPdf(analise, [n])   → PDF de UMA pergunta (seção n)
 *   gerarPdf(analise)        → RELATÓRIO FINAL com todas as seções
 *
 * Folha A4 deitada (tabelas largas), cabeçalho com título, empresa e data em
 * todas as páginas, e numeração no rodapé. As linhas das tabelas são
 * coloridas conforme a criticidade (vermelho, laranja, amarelo, verde).
 * Emojis não existem nas fontes do PDF, por isso são trocados por texto.
 * ============================================================================
 */
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { zipSync } from "fflate";
import type { Analise, Produto, Secao, Tom } from "./motor";

const TITULO = "RESPOSTAS TAREFAS — CONTROLE DIÁRIO DE ESTOQUE";
const EMPRESA = "Produtos Primavera — RN / Vendas";

// Cores do padrão Primavera
const VINHO: [number, number, number] = [92, 26, 34];
const VERMELHO: [number, number, number] = [217, 38, 28];
const FUNDO: Record<Tom, [number, number, number] | null> = {
  critico: [253, 226, 224],
  atencao: [253, 236, 214],
  monitorar: [252, 246, 210],
  normal: [229, 244, 234],
  indefinido: [238, 238, 238],
};

/** Deixa o texto compatível com a fonte do PDF (sem emojis e símbolos fora do padrão). */
export function limpar(s: string) {
  return (
    s
      .replace(/⚠️?/g, "ATENÇÃO:")
      .replace(/🔴/g, "")
      .replace(/🟠/g, "")
      .replace(/🟡/g, "")
      .replace(/🟢/g, "")
      .replace(/⚪/g, "")
      .replace(/🛠️?/g, "")
      .replace(/[−–]/g, "-")
      .replace(/→/g, "->")
      .replace(/≤/g, "<=")
      .replace(/≥/g, ">=")
      .replace(/≠/g, "<>")
      // eslint-disable-next-line no-control-regex
      .replace(/[^\u0000-ÿ—•…“”‘’]/g, "") // remove o que a fonte não tem
      .replace(/\s{2,}/g, " ")
      .trim()
  );
}

function cabecalhoPagina(doc: jsPDF, a: Analise) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(...VINHO);
  doc.rect(0, 0, w, 14, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(limpar(TITULO), 10, 9);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(limpar(`${EMPRESA} · Data de referência: ${a.cab.data}`), w - 10, 9, { align: "right" });
  doc.setTextColor(0, 0, 0);
}

function rodape(doc: jsPDF) {
  const n = doc.getNumberOfPages();
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(110, 110, 110);
    doc.text(
      limpar(
        `Gerado pelo Primavera Estoque em ${new Date().toLocaleString("pt-BR")} · Somente dados dos relatórios enviados e da Tabela de Referência · Produtos em KG excluídos`,
      ),
      10,
      h - 6,
    );
    doc.text(`Página ${i} de ${n}`, w - 10, h - 6, { align: "right" });
  }
}

/** Escreve parágrafos com quebra de linha automática; devolve a nova posição y. */
function paragrafos(doc: jsPDF, textos: string[], y: number, tamanho = 8.5) {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(tamanho);
  for (const t of textos) {
    const linhas = doc.splitTextToSize(limpar(t), w - 20) as string[];
    for (const l of linhas) {
      if (y > h - 14) {
        doc.addPage();
        y = 22;
      }
      doc.text(l, 10, y);
      y += tamanho * 0.45;
    }
    y += 1.2;
  }
  return y;
}

function blocoIdentificacao(doc: jsPDF, a: Analise, y: number) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...VINHO);
  doc.text(limpar(TITULO), 10, y);
  doc.setTextColor(0, 0, 0);
  y += 6;
  return (
    paragrafos(
      doc,
      [
        `Empresa: ${EMPRESA}`,
        `Data de referência: ${a.cab.data}`,
        `Filial: ${a.cab.filial}`,
        `Período de movimentação analisado: ${a.cab.periodo}`,
        `Relatórios utilizados: ${a.cab.relatorios.join("; ")}`,
      ],
      y,
      8.5,
    ) + 2
  );
}

const COR: Record<Tom, [number, number, number]> = {
  critico: [198, 42, 31],
  atencao: [214, 120, 24],
  monitorar: [196, 160, 24],
  normal: [40, 130, 80],
  indefinido: [150, 150, 150],
};

/** Gráfico de barras horizontais desenhado direto no PDF (sem imagem). */
function grafico(
  doc: jsPDF,
  a: Analise,
  y: number,
  titulo: string,
  itens: { rotulo: string; valor: number; tom: Tom; texto?: string }[],
) {
  const h = doc.internal.pageSize.getHeight();
  const alturaTotal = 8 + itens.length * 6.2;
  if (y + alturaTotal > h - 14) {
    doc.addPage();
    cabecalhoPagina(doc, a);
    y = 22;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...VINHO);
  doc.text(limpar(titulo), 10, y);
  doc.setTextColor(0, 0, 0);
  y += 4;
  const max = Math.max(1, ...itens.map((i) => i.valor));
  const x0 = 78;
  const largura = 150;
  doc.setFontSize(7.5);
  for (const i of itens) {
    doc.setFont("helvetica", "normal");
    doc.text(limpar(i.rotulo).slice(0, 48), 10, y + 3.4);
    doc.setFillColor(240, 233, 222);
    doc.rect(x0, y, largura, 4.2, "F");
    doc.setFillColor(...COR[i.tom]);
    doc.rect(x0, y, Math.max(0.6, (i.valor / max) * largura), 4.2, "F");
    doc.setFont("helvetica", "bold");
    doc.text(limpar(i.texto ?? String(i.valor)), x0 + largura + 3, y + 3.4);
    y += 6.2;
  }
  return y + 4;
}

function graficosDaSecao(doc: jsPDF, a: Analise, s: Secao, y: number) {
  if (s.id === "panorama") {
    const c = (t: Tom) => a.produtos.filter((p) => p.matriz === t).length;
    y = grafico(doc, a, y, "Matriz de prioridade (quantidade de produtos)", [
      { rotulo: "Ação imediata", valor: c("critico"), tom: "critico" },
      { rotulo: "Acompanhar", valor: c("atencao"), tom: "atencao" },
      { rotulo: "Monitorar", valor: c("monitorar"), tom: "monitorar" },
      { rotulo: "Não determinável", valor: c("indefinido"), tom: "indefinido" },
      { rotulo: "Normal", valor: c("normal"), tom: "normal" },
    ]);
  }
  if (s.id === "ruptura") {
    const top = a.produtos
      .filter((p) => p.cobertura != null && p.consumoDia)
      .sort((x, z) => x.cobertura! - z.cobertura!)
      .slice(0, 10);
    if (top.length)
      y = grafico(
        doc,
        a,
        y,
        "As 10 menores coberturas estimadas (dias) — critério sugerido",
        top.map((p) => ({
          rotulo: `${p.codigo} ${p.nome}`,
          valor: p.cobertura!,
          tom: p.risco ?? "normal",
          texto: `${p.cobertura!.toFixed(1).replace(".", ",")} d`,
        })),
      );
  }
  return y;
}

function escreverSecao(doc: jsPDF, a: Analise, s: Secao, y: number) {
  const h = doc.internal.pageSize.getHeight();
  if (y > h - 40) {
    doc.addPage();
    y = 22;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...VERMELHO);
  doc.text(limpar(`${s.n}. ${s.titulo}`), 10, y);
  doc.setTextColor(0, 0, 0);
  y += 5;
  y = paragrafos(doc, s.textos, y);
  y = graficosDaSecao(doc, a, s, y);

  for (const t of s.tabelas) {
    if (y > h - 30) {
      doc.addPage();
      y = 22;
    }
    if (t.titulo) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(...VINHO);
      doc.text(limpar(t.titulo), 10, y);
      doc.setTextColor(0, 0, 0);
      y += 2.5;
    }
    if (!t.linhas.length) {
      y = paragrafos(doc, [t.vazio ?? "Nenhum produto identificado nos dados disponíveis."], y + 3);
      continue;
    }
    autoTable(doc, {
      startY: y + 1,
      head: [t.colunas.map(limpar)],
      body: t.linhas.map((l) => l.celulas.map((c) => limpar(String(c)))),
      margin: { left: 10, right: 10, top: 20, bottom: 12 },
      styles: {
        font: "helvetica",
        fontSize: 7,
        cellPadding: 1.4,
        overflow: "linebreak",
        valign: "top",
        lineColor: [225, 215, 205],
        lineWidth: 0.1,
      },
      headStyles: { fillColor: VINHO, textColor: 255, fontStyle: "bold", fontSize: 7 },
      columnStyles: t.colunas[0] === "Código" ? { 0: { cellWidth: 14 } } : {},
      rowPageBreak: "avoid",
      didParseCell: (d) => {
        if (d.section !== "body") return;
        const tom = t.linhas[d.row.index]?.tom;
        const cor = tom ? FUNDO[tom] : null;
        if (cor) d.cell.styles.fillColor = cor;
      },
      willDrawPage: () => cabecalhoPagina(doc, a),
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 6;
  }
  if (s.notas.length)
    y =
      paragrafos(
        doc,
        s.notas.map((n) => `Obs.: ${n}`),
        y,
        7.5,
      ) + 2;
  return y + 3;
}

/**
 * Gera e baixa o PDF.
 * @param numeros seções a incluir (ex.: [4] = só "Estoque negativo"). Vazio = relatório final completo.
 */
export function montarPdf(a: Analise, numeros: number[] = [], extras: Secao[] = []) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  cabecalhoPagina(doc, a);
  let y = blocoIdentificacao(doc, a, 24);
  const todas = [...a.secoes, ...extras];
  const secoes = numeros.length ? todas.filter((s) => numeros.includes(s.n)) : todas;
  for (const s of secoes) y = escreverSecao(doc, a, s, y);

  // Relatório final: resumo para WhatsApp no fim, como anexo
  if (!numeros.length) {
    doc.addPage();
    cabecalhoPagina(doc, a);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...VERMELHO);
    doc.text("Anexo — Resumo para WhatsApp", 10, 24);
    doc.setTextColor(0, 0, 0);
    paragrafos(
      doc,
      a.whatsapp
        .replace(/\*/g, "")
        .split("\n")
        .filter((l) => l.trim()),
      30,
      8,
    );
  }
  rodape(doc);
  return doc;
}

/** Monta e baixa o PDF; devolve o nome do arquivo. */
export function gerarPdf(a: Analise, numeros: number[] = [], extras: Secao[] = []) {
  const doc = montarPdf(a, numeros, extras);
  const data = a.cab.data.replace(/\//g, "-");
  const nome =
    numeros.length === 1
      ? `tarefa-${String(numeros[0]).padStart(2, "0")}-${[...a.secoes, ...extras].find((s) => s.n === numeros[0])?.id ?? "secao"}-${data}.pdf`
      : `RESPOSTAS-TAREFAS-${data}.pdf`;
  doc.save(nome);
  return nome;
}

/* ============================================================================
 * Folha de contagem para imprimir (quartas e sextas)
 * Ordem: ação imediata → acompanhar → demais, e dentro de cada uma por grupo.
 * "Contagem cega" (padrão): não mostra o saldo do sistema para não influenciar.
 * ========================================================================== */
export function montarFolhaContagem(a: Analise, produtos: Produto[], mostrarSaldo = false) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const w = doc.internal.pageSize.getWidth();
  const ordem: Tom[] = ["critico", "atencao", "monitorar", "indefinido", "normal"];
  const lista = [...produtos].sort(
    (x, z) =>
      ordem.indexOf(x.matriz) - ordem.indexOf(z.matriz) ||
      x.grupo.localeCompare(z.grupo) ||
      x.nome.localeCompare(z.nome),
  );

  const topo = () => {
    doc.setFillColor(...VINHO);
    doc.rect(0, 0, w, 12, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("FOLHA DE CONTAGEM FÍSICA — PRODUTOS PRIMAVERA", 10, 8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(limpar(`${a.cab.filial} · base ${a.cab.data}`), w - 10, 8, { align: "right" });
    doc.setTextColor(0, 0, 0);
  };
  topo();
  doc.setFontSize(9);
  doc.text(
    "Data da contagem: ____/____/________     Conferente: ______________________________     Início: ____:____   Fim: ____:____",
    10,
    20,
  );
  doc.setFontSize(7.5);
  doc.setTextColor(90, 90, 90);
  doc.text(
    limpar(
      `${lista.length} produtos · críticos primeiro, depois por grupo · ${mostrarSaldo ? "com saldo do sistema" : "contagem cega (saldo do sistema oculto)"} · produtos em KG fora`,
    ),
    10,
    25,
  );
  doc.setTextColor(0, 0, 0);

  const prioridade: Record<Tom, string> = {
    critico: "IMEDIATA",
    atencao: "Acompanhar",
    monitorar: "Monitorar",
    indefinido: "-",
    normal: "-",
  };
  autoTable(doc, {
    startY: 28,
    head: [
      [
        "Nº",
        "Código",
        "Produto",
        "UN",
        "Grupo",
        "Prior.",
        ...(mostrarSaldo ? ["Sistema"] : []),
        "Contagem",
        "Obs.",
      ],
    ],
    body: lista.map((p, i) => [
      String(i + 1),
      p.codigo,
      limpar(p.nome),
      p.unidade,
      limpar(p.grupo.replace(/^\d+\.\d+\s*-\s*/, "")),
      prioridade[p.matriz],
      ...(mostrarSaldo ? [p.saldo == null ? "-" : p.saldo.toLocaleString("pt-BR")] : []),
      "",
      "",
    ]),
    margin: { left: 8, right: 8, top: 16, bottom: 12 },
    styles: {
      font: "helvetica",
      fontSize: 7.5,
      cellPadding: 1.8,
      minCellHeight: 7,
      valign: "middle",
      lineColor: [200, 190, 180],
      lineWidth: 0.15,
    },
    headStyles: { fillColor: VINHO, textColor: 255, fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 13 },
      3: { cellWidth: 9 },
      5: { cellWidth: 21 },
      [mostrarSaldo ? 7 : 6]: { cellWidth: 24 },
      [mostrarSaldo ? 8 : 7]: { cellWidth: 30 },
    },
    didParseCell: (d) => {
      if (d.section === "body" && lista[d.row.index]?.matriz === "critico" && d.column.index === 5)
        d.cell.styles.textColor = VERMELHO;
    },
    willDrawPage: topo,
  });
  rodape(doc);
  return doc;
}

export function gerarFolhaContagem(a: Analise, produtos: Produto[], mostrarSaldo = false) {
  const nome = `folha-contagem-${a.cab.data.replace(/\//g, "-")}.pdf`;
  montarFolhaContagem(a, produtos, mostrarSaldo).save(nome);
  return nome;
}

/* ============================================================================
 * Todas as tarefas, UM PDF POR TAREFA, num único arquivo .zip
 * (o navegador baixa um arquivo só; dentro dele vem um PDF por pergunta)
 * ========================================================================== */
export function nomePdfSecao(a: Analise, s: Secao) {
  return `tarefa-${String(s.n).padStart(2, "0")}-${s.id}-${a.cab.data.replace(/\//g, "-")}.pdf`;
}

export function montarZipTarefas(a: Analise, extras: Secao[] = []) {
  const arquivos: Record<string, Uint8Array> = {};
  for (const s of [...a.secoes, ...extras]) {
    arquivos[nomePdfSecao(a, s)] = new Uint8Array(
      montarPdf(a, [s.n], extras).output("arraybuffer"),
    );
  }
  return zipSync(arquivos, { level: 0 }); // PDF já é comprimido
}

export function gerarPdfsSeparados(a: Analise, extras: Secao[] = []) {
  const nome = `tarefas-separadas-${a.cab.data.replace(/\//g, "-")}.zip`;
  const blob = new Blob([montarZipTarefas(a, extras)], { type: "application/zip" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  return nome;
}
