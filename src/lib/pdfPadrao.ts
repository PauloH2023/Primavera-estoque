/**
 * ============================================================================
 * PRIMAVERA Estoque — pdfPadrao.ts
 * ----------------------------------------------------------------------------
 * PDF no padrão Primavera para QUALQUER lista do app (o mesmo conteúdo do
 * Excel), e o PDF individual de uma avaria/devolução (com fotos).
 * Todo PDF traz: título, filtros/período, data de emissão, responsável e
 * "Página X de Y".
 * ============================================================================
 */
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { limpar } from "./analise/pdf";
import { lerAnexo } from "./anexos";
import {
  boletoLabel,
  condicaoLabel,
  lacreLabel,
  statusLabel,
  triagemLabel,
  valorEstimado,
  valorItem,
} from "./ocorrencias";
import { getState, type Ocorrencia } from "./store";

const VINHO: [number, number, number] = [92, 26, 34];
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const responsavel = () => getState().rules.usuario || "Auxiliar de Logística";
const fim = (doc: jsPDF) =>
  (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 30;

function cabecalho(doc: jsPDF, titulo: string, direita: string) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(...VINHO);
  doc.rect(0, 0, w, 14, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(limpar(`${titulo.toUpperCase()} — PRIMAVERA ESTOQUE`), 10, 9);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(limpar(direita), w - 10, 9, { align: "right" });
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
        `Gerado pelo Primavera Estoque em ${new Date().toLocaleString("pt-BR")} · ${responsavel()}`,
      ),
      10,
      h - 6,
    );
    doc.text(`Página ${i} de ${n}`, w - 10, h - 6, { align: "right" });
  }
}

const texto = (v: unknown) =>
  v == null ? "" : typeof v === "number" ? v.toLocaleString("pt-BR") : limpar(String(v));

/**
 * Colunas que somam no rodapé do PDF: as que têm pelo menos um número e
 * nenhum texto ("" não conta). Preço unitário não soma — o total de preços
 * unitários não faria sentido. Quantidades somam juntas: o total vale quando
 * a lista é de um mesmo tipo de unidade; o rodapé usa o mesmo formato dos
 * números da tabela.
 */
export function colunasTotais(
  linhas: Record<string, unknown>[],
  cols: string[],
): Record<string, number> {
  const totais: Record<string, number> = {};
  for (const c of cols) {
    if (/unit/i.test(c)) continue; // "Valor unitário": somar preço unitário não faz sentido
    let soma = 0;
    let achou = false;
    let ok = true;
    for (const l of linhas) {
      const v = l[c];
      if (v === "" || v == null) continue;
      if (typeof v !== "number" || !Number.isFinite(v)) {
        ok = false;
        break;
      }
      soma += v;
      achou = true;
    }
    if (ok && achou) totais[c] = +soma.toFixed(2);
  }
  return totais;
}

/**
 * PDF de uma lista (as mesmas linhas usadas no Excel: objetos com as colunas).
 * `filtros` vai no cabeçalho (ex.: "Situação: em aberto · Busca: NF 123").
 * Quando alguma coluna numérica soma, o rodapé traz o total ("Total" na
 * primeira coluna; colunas de texto ficam vazias).
 */
export function montarPdfLista(
  titulo: string,
  linhas: Record<string, unknown>[],
  filtros = "",
  colunas?: string[],
) {
  const cols = colunas ?? Object.keys(linhas[0] ?? { "Sem dados": "" });
  const doc = new jsPDF({
    orientation: cols.length > 6 ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  });
  const direita = `Emitido em ${new Date().toLocaleString("pt-BR")} · ${responsavel()}`;
  cabecalho(doc, titulo, direita);
  doc.setFontSize(9);
  doc.text(
    limpar(`${linhas.length} registro(s)${filtros ? ` · Filtros: ${filtros}` : ""}`),
    10,
    20,
  );
  const totais = colunasTotais(linhas, cols);
  const temTotal = Object.keys(totais).length > 0;
  autoTable(doc, {
    startY: 24,
    head: [cols.map(texto)],
    body: linhas.length
      ? linhas.map((l) => cols.map((c) => texto(l[c])))
      : [[...cols.map((_, i) => (i === 0 ? "Nenhum registro" : ""))]],
    ...(temTotal
      ? {
          foot: [
            cols.map((c, i) =>
              c in totais ? texto(totais[c]) : i === 0 ? "Total" : "",
            ),
          ],
        }
      : {}),
    headStyles: { fillColor: VINHO, fontSize: cols.length > 10 ? 6.5 : 7.5 },
    footStyles: {
      fillColor: VINHO,
      textColor: 255,
      fontStyle: "bold",
      fontSize: cols.length > 10 ? 6.5 : 7.5,
    },
    styles: { fontSize: cols.length > 10 ? 6.5 : 7.5, cellPadding: 1.4, overflow: "linebreak" },
    margin: { top: 18, left: 8, right: 8 },
    willDrawPage: () => cabecalho(doc, titulo, direita),
  });
  rodape(doc);
  return doc;
}

export function baixarPdfLista(
  titulo: string,
  linhas: Record<string, unknown>[],
  arquivo: string,
  filtros = "",
  colunas?: string[],
) {
  montarPdfLista(titulo, linhas, filtros, colunas).save(
    `${arquivo}-${new Date().toISOString().slice(0, 10)}.pdf`,
  );
}

/** Converte um arquivo (foto) para incluir no PDF. */
async function fotoDataUrl(id: string): Promise<{ url: string; w: number; h: number } | null> {
  const blob = await lerAnexo(id).catch(() => undefined);
  if (!blob || !blob.type.startsWith("image/")) return null;
  const url = await new Promise<string>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsDataURL(blob);
  });
  const dim = await new Promise<{ w: number; h: number }>((ok) => {
    const img = new Image();
    img.onload = () => ok({ w: img.width, h: img.height });
    img.onerror = () => ok({ w: 4, h: 3 });
    img.src = url;
  });
  return { url, ...dim };
}

/** PDF individual de uma avaria ou devolução (dados, itens, lacres, fotos, linha do tempo). */
export async function montarPdfOcorrencia(o: Ocorrencia) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const w = doc.internal.pageSize.getWidth();
  const titulo = o.tipo === "avaria" ? "Registro de avaria" : "Registro de devolução";
  const direita = `${o.numero} · ${statusLabel[o.status]}`;
  cabecalho(doc, titulo, direita);

  const dados: [string, string][] = [
    ["Número", o.numero],
    ["Data / hora", new Date(o.data).toLocaleString("pt-BR")],
    ["NF", o.nf],
    ...(o.tipo === "devolucao" && o.nfDevolucao
      ? ([["NF / doc. da devolução", o.nfDevolucao]] as [string, string][])
      : []),
    ...(o.emissaoNf
      ? ([["Emissão da NF", o.emissaoNf.split("-").reverse().join("/")]] as [string, string][])
      : []),
    ...(o.valorNf !== undefined ? ([["Valor da NF", reais(o.valorNf)]] as [string, string][]) : []),
    ["Cliente", `${o.clienteNome}${o.clienteCodigo ? ` (${o.clienteCodigo})` : ""}`],
    ["Motorista / rota", `${o.motorista} / ${o.rota}`],
    ...(o.tipo === "avaria"
      ? ([
          ["Origem / tipo", `${o.origem} / ${o.classificacao}`],
          ["Papel de avaria", o.papel || "-"],
          ["Pedido / vendedor", `${o.pedido || "-"} / ${o.vendedor || "-"}`],
          [
            "Lacre(s)",
            o.lacres.map((l) => `${l.numero} (${lacreLabel[l.situacao]})`).join(", ") || "-",
          ],
          ["Valor estimado", reais(valorEstimado(o))],
        ] as [string, string][])
      : ([
          ["Motivo", o.classificacao],
          ["Recebido por", o.recebidoPor],
          ["Boleto", boletoLabel[o.boleto]],
        ] as [string, string][])),
    ["Situação", statusLabel[o.status]],
    ["Registrado por", `${o.criadoPor} em ${new Date(o.criadoEm).toLocaleString("pt-BR")}`],
  ];
  autoTable(doc, {
    startY: 20,
    body: dados.map(([k, v]) => [limpar(k), limpar(v)]),
    styles: { fontSize: 8.5, cellPadding: 1.6 },
    columnStyles: { 0: { cellWidth: 45, fontStyle: "bold", fillColor: [246, 240, 232] } },
    margin: { left: 10, right: 10, top: 18 },
    theme: "grid",
  });

  // Rodapé com o total da tabela de itens: o valor (R$) sempre soma; a
  // quantidade só soma quando todos os itens usam a mesma unidade (somar UN
  // com KG não faria sentido) — na devolução, sem unidade única não há rodapé.
  const mesmaUnidade =
    o.itens.length > 0 && o.itens.every((i) => i.unidade === o.itens[0]!.unidade);
  const somaQtd = (f: (i: (typeof o.itens)[number]) => number | null | undefined) =>
    +o.itens.reduce((t, i) => t + (f(i) ?? 0), 0).toFixed(2);
  const peQtd = (n: number) =>
    mesmaUnidade ? `${n.toLocaleString("pt-BR")} ${o.itens[0]!.unidade}` : "";
  const peItens =
    o.itens.length === 0
      ? undefined
      : o.tipo === "avaria"
        ? [["Total", "", peQtd(somaQtd((i) => i.quantidade)), "", "", reais(valorEstimado(o))]]
        : mesmaUnidade
          ? [
              [
                "Total",
                "",
                peQtd(somaQtd((i) => i.quantidade)),
                peQtd(somaQtd((i) => i.qtdConferida)),
                "",
                "",
              ],
            ]
          : undefined;

  autoTable(doc, {
    startY: fim(doc) + 5,
    head: [
      o.tipo === "avaria"
        ? ["Código", "Produto", "Quantidade", "Avaria", "Valor unit.", "Valor"]
        : ["Código", "Produto", "Qtd. NF", "Conferido", "Condição", "Triagem"],
    ],
    body: o.itens.map((i) =>
      o.tipo === "avaria"
        ? [
            i.codigo,
            limpar(i.nome),
            `${i.quantidade.toLocaleString("pt-BR")} ${i.unidade}`,
            i.total ? "Total" : "Parcial",
            i.valorUnit == null ? "-" : reais(i.valorUnit),
            valorItem(i) == null ? "-" : reais(valorItem(i)!),
          ]
        : [
            i.codigo,
            limpar(i.nome),
            `${i.quantidade.toLocaleString("pt-BR")} ${i.unidade}`,
            `${(i.qtdConferida ?? 0).toLocaleString("pt-BR")}${i.qtdConferida !== i.quantidade ? " (DIVERGENTE)" : ""}`,
            limpar(
              `${i.embalagem === "danificada" ? "Emb. danificada" : "Emb. íntegra"} / ${i.condicao ? condicaoLabel[i.condicao] : "-"}`,
            ),
            limpar(i.destino ? triagemLabel[i.destino] : "-"),
          ],
    ),
    ...(peItens ? { foot: peItens } : {}),
    headStyles: { fillColor: VINHO },
    footStyles: { fillColor: VINHO, textColor: 255, fontStyle: "bold", fontSize: 8 },
    styles: { fontSize: 8 },
    margin: { left: 10, right: 10, top: 18 },
  });

  let y = fim(doc) + 6;
  if (o.descricao) {
    doc.setFontSize(8.5);
    const linhas = doc.splitTextToSize(limpar(`Descrição: ${o.descricao}`), w - 20);
    doc.text(linhas, 10, y);
    y += linhas.length * 4 + 3;
  }

  // Fotos (até 6), duas por linha
  const fotos = (await Promise.all(o.anexos.slice(0, 6).map((a) => fotoDataUrl(a.id)))).filter(
    (f): f is NonNullable<typeof f> => !!f,
  );
  if (fotos.length) {
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    if (y > 230) {
      doc.addPage();
      cabecalho(doc, titulo, direita);
      y = 22;
    }
    doc.text("Fotos", 10, y);
    doc.setFont("helvetica", "normal");
    y += 3;
    const larg = (w - 25) / 2;
    for (let i = 0; i < fotos.length; i++) {
      const f = fotos[i]!;
      const alt = Math.min(70, (larg * f.h) / f.w);
      const x = i % 2 === 0 ? 10 : 15 + larg;
      if (i % 2 === 0 && y + alt > 280) {
        doc.addPage();
        cabecalho(doc, titulo, direita);
        y = 22;
      }
      doc.addImage(f.url, "JPEG", x, y, (alt * f.w) / f.h, alt);
      if (i % 2 === 1 || i === fotos.length - 1) y += alt + 4;
    }
  }
  if (o.anexos.length > fotos.length)
    doc.text(
      limpar(
        `Outros anexos: ${o.anexos
          .filter((a) => !a.tipo.startsWith("image/"))
          .map((a) => a.nome)
          .join(", ")}`,
      ),
      10,
      Math.min(y + 2, 285),
    );

  autoTable(doc, {
    startY: Math.min(y + 6, 270),
    head: [["Data", "Responsável", "Linha do tempo"]],
    body: o.historico.map((h) => [
      new Date(h.data).toLocaleString("pt-BR"),
      limpar(h.usuario),
      limpar(h.acao),
    ]),
    headStyles: { fillColor: VINHO },
    styles: { fontSize: 7.5 },
    columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 35 } },
    margin: { left: 10, right: 10, top: 18 },
    willDrawPage: () => cabecalho(doc, titulo, direita),
  });

  // Assinaturas (para imprimir e colher no papel)
  let ya = fim(doc) + 20;
  if (ya > 270) {
    doc.addPage();
    cabecalho(doc, titulo, direita);
    ya = 40;
  }
  doc.setFontSize(8);
  const campos =
    o.tipo === "avaria"
      ? ["Responsável pelo registro", "Motorista"]
      : ["Recebido por", "Motorista"];
  campos.forEach((c, i) => {
    const x = i === 0 ? 15 : w / 2 + 5;
    doc.line(x, ya, x + w / 2 - 25, ya);
    doc.text(c, x, ya + 4);
  });

  rodape(doc);
  return doc;
}

export async function baixarPdfOcorrencia(o: Ocorrencia) {
  (await montarPdfOcorrencia(o)).save(`${o.numero}.pdf`);
}
