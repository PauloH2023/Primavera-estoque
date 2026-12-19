/**
 * ============================================================================
 * PRIMAVERA Estoque — graficoPdf.ts
 * ----------------------------------------------------------------------------
 * Baixar UM gráfico (Recharts/SVG) em PDF, com o botão pequeno de PDF no
 * cabeçalho de cada card de gráfico.
 *
 * Como funciona (sem dependência nova, só o jsPDF que o app já usa):
 * 1. `prepararSvg` clona o <svg> do gráfico e cola os estilos calculados
 *    dentro dele. O SVG sozinho não enxerga as variáveis CSS da página
 *    (tipo var(--neon-verde)), então sem isso o gráfico sairia sem cor.
 * 2. `svgParaImagem` desenha esse SVG num canvas e vira PNG.
 * 3. `montarPdfGrafico` monta o PDF no padrão Primavera (faixa vinho com o
 *    título, rodapé com data/responsável e "Página X de Y", igual ao
 *    pdfPadrao.ts), com a imagem do gráfico e a legenda, se houver.
 * 4. `baixarGraficoPdf` junta tudo e salva o arquivo.
 *
 * Limites honestos: o brilho neon dos gráficos (drop-shadow do CSS) não vai
 * para o PDF — o desenho sai limpo, sem o brilho. A legenda em HTML do
 * Recharts também não faz parte do SVG; por isso o botão aceita a legenda
 * do gráfico, que é desenhada no PDF.
 * ============================================================================
 */
import { jsPDF } from "jspdf";
import { limpar } from "./analise/pdf";
import { getState } from "./store";

const VINHO: [number, number, number] = [92, 26, 34];

export type LegendaGrafico = { cor: string; texto: string }[];

/** "Entradas × saídas" -> "grafico-entradas-x-saidas.pdf" */
export function nomeArquivoGrafico(titulo: string): string {
  const slug = titulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/×/g, "x")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `grafico-${slug || "sem-titulo"}.pdf`;
}

// Estilos que fazem diferença no desenho do gráfico e precisam ir junto
// com o SVG (o resto — brilho neon, sombras — fica na página).
const PROPS_INLINE = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
  "letter-spacing",
];

/** Troca var(--x, fallback) pelo valor calculado da variável na página. */
function resolverVar(valor: string, raiz: CSSStyleDeclaration): string {
  return valor.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g,
    (_m, nome: string, fallback?: string) => {
      const calculado = raiz.getPropertyValue(nome).trim();
      return calculado || (fallback ?? "").trim();
    },
  );
}

/**
 * Clona o <svg> com os estilos colados dentro dele e devolve o texto do
 * SVG pronto para virar imagem, com largura e altura reais.
 */
export function prepararSvg(svg: SVGSVGElement): {
  texto: string;
  largura: number;
  altura: number;
} {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const rect = svg.getBoundingClientRect();
  const largura = Math.max(
    1,
    Math.round(rect.width || Number(svg.getAttribute("width")) || 800),
  );
  const altura = Math.max(
    1,
    Math.round(rect.height || Number(svg.getAttribute("height")) || 300),
  );
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(largura));
  clone.setAttribute("height", String(altura));

  const raiz = getComputedStyle(document.documentElement);
  const originais = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const clones = [clone, ...Array.from(clone.querySelectorAll("*"))];
  originais.forEach((el, i) => {
    const copia = clones[i];
    if (!copia) return;
    const calculado = getComputedStyle(el);
    for (const prop of PROPS_INLINE) {
      const valor = calculado.getPropertyValue(prop);
      if (valor) (copia as HTMLElement).style.setProperty(prop, resolverVar(valor, raiz));
    }
    // Atributos com var(--...) não resolvem fora da página: resolve na mão.
    for (const attr of ["fill", "stroke"]) {
      const valor = el.getAttribute(attr);
      if (valor && valor.includes("var(")) {
        copia.setAttribute(attr, resolverVar(valor, raiz));
      }
    }
  });

  return { texto: new XMLSerializer().serializeToString(clone), largura, altura };
}

/** Desenha o SVG num canvas (fundo branco) e devolve o PNG em base64. */
export async function svgParaImagem(
  svg: SVGSVGElement,
  escala = 2,
): Promise<{ png: string; largura: number; altura: number }> {
  const { texto, largura, altura } = prepararSvg(svg);
  const blob = new Blob([texto], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () =>
        reject(new Error("Não consegui transformar o gráfico em imagem."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = largura * escala;
    canvas.height = altura * escala;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Este navegador não permite gerar a imagem do gráfico.");
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { png: canvas.toDataURL("image/png"), largura, altura };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const responsavel = () => getState().rules.usuario || "Auxiliar de Logística";

/** Faixa vinho com o título, no mesmo padrão dos outros PDFs do app. */
function cabecalhoGrafico(doc: jsPDF, titulo: string) {
  const w = doc.internal.pageSize.getWidth();
  const data = new Date().toLocaleDateString("pt-BR");
  doc.setFillColor(...VINHO);
  doc.rect(0, 0, w, 14, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(limpar(`${titulo.toUpperCase()} — PRIMAVERA ESTOQUE`), 10, 9);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(limpar(data), w - 10, 9, { align: "right" });
  doc.setTextColor(0, 0, 0);
}

/** Rodapé com data/responsável e "Página X de Y", igual aos outros PDFs. */
function rodapeGrafico(doc: jsPDF) {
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

/** "var(--neon-verde)" ou "#00b86b" -> [r, g, b] para o jsPDF. */
function corParaRgb(cor: string): [number, number, number] {
  const c = cor.trim();
  const variavel = /^var\(\s*(--[\w-]+)/.exec(c);
  const valor = variavel
    ? getComputedStyle(document.documentElement)
        .getPropertyValue(variavel[1] ?? "")
        .trim() || c
    : c;
  const hex = /^#([0-9a-f]{6})$/i.exec(valor);
  if (hex) {
    const n = parseInt(hex[1] ?? "0", 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(valor);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return [60, 60, 60]; // cinza escuro quando a cor não resolve
}

/**
 * Monta o PDF do gráfico: cabeçalho vinho, imagem centralizada e legenda
 * (se houver) embaixo. Paisagem para gráfico largo, retrato para alto.
 */
export function montarPdfGrafico(
  titulo: string,
  png: string,
  largura: number,
  altura: number,
  legenda: LegendaGrafico = [],
): jsPDF {
  const paisagem = largura >= altura;
  const doc = new jsPDF({
    orientation: paisagem ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  cabecalhoGrafico(doc, titulo);

  const margem = 10;
  const topo = 18;
  const base = h - 12;
  const dispW = w - margem * 2;
  const dispH = base - topo;
  const escala = Math.min(dispW / largura, dispH / altura);
  const imgW = largura * escala;
  const imgH = altura * escala;
  const x = margem + (dispW - imgW) / 2;
  const y = topo + (dispH - imgH) / 2;
  doc.addImage(png, "PNG", x, y, imgW, imgH);

  // Legenda: quadradinho de cor + texto, fluindo em linhas embaixo da imagem.
  if (legenda.length > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(60, 60, 60);
    let lx = margem;
    let ly = y + imgH + 7;
    for (const item of legenda) {
      const texto = limpar(item.texto);
      const larguraTexto = doc.getTextWidth(texto);
      if (lx + 4.5 + larguraTexto > w - margem && lx > margem) {
        lx = margem;
        ly += 6;
      }
      const [r, g, b] = corParaRgb(item.cor);
      doc.setFillColor(r, g, b);
      doc.rect(lx, ly - 3, 3, 3, "F");
      doc.text(texto, lx + 4.5, ly);
      lx += 4.5 + larguraTexto + 6;
    }
  }

  rodapeGrafico(doc);
  return doc;
}

/**
 * Baixa o gráfico que está dentro de `elemento` em PDF. `arquivo` é o nome
 * do arquivo sem "grafico-" e sem ".pdf" (ex.: "entradas-x-saidas"); se não
 * vier, o nome sai do título. `legenda` desenha a legenda no PDF (a legenda
 * em HTML do Recharts não faz parte do SVG).
 */
export async function baixarGraficoPdf(
  titulo: string,
  elemento: HTMLElement | null,
  arquivo?: string,
  legenda: LegendaGrafico = [],
): Promise<void> {
  const svg = elemento?.querySelector("svg");
  if (!svg) {
    throw new Error(
      "Não encontrei o gráfico nesta tela. Recarregue a página e tente de novo.",
    );
  }
  const { png, largura, altura } = await svgParaImagem(svg as SVGSVGElement);
  const doc = montarPdfGrafico(titulo, png, largura, altura, legenda);
  const nome = arquivo
    ? `grafico-${nomeArquivoGrafico(arquivo).replace(/^grafico-/, "")}`
    : nomeArquivoGrafico(titulo);
  doc.save(nome);
}
