/** Testes do download de gráfico em PDF. Rode com: npm test */
import { describe, expect, it } from "vitest";
import {
  baixarGraficoPdf,
  montarPdfGrafico,
  nomeArquivoGrafico,
  prepararSvg,
} from "@/lib/graficoPdf";

// PNG 1x1 transparente, para montar o PDF sem precisar de canvas.
const PNG_1X1 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("nomeArquivoGrafico", () => {
  it("monta o nome do arquivo a partir do título", () => {
    expect(nomeArquivoGrafico("Entradas × saídas")).toBe("grafico-entradas-x-saidas.pdf");
    expect(nomeArquivoGrafico("Evolução do estoque")).toBe(
      "grafico-evolucao-do-estoque.pdf",
    );
    expect(nomeArquivoGrafico("Situação dos registros")).toBe(
      "grafico-situacao-dos-registros.pdf",
    );
    expect(nomeArquivoGrafico("")).toBe("grafico-sem-titulo.pdf");
  });
});

describe("prepararSvg", () => {
  it("resolve var(--...) e devolve o SVG com largura e altura", () => {
    document.documentElement.style.setProperty("--neon-verde", "#00b86b");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "400");
    svg.setAttribute("height", "200");
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("fill", "var(--neon-verde)");
    svg.appendChild(rect);
    document.body.appendChild(svg);
    try {
      const { texto, largura, altura } = prepararSvg(svg);
      expect(largura).toBe(400);
      expect(altura).toBe(200);
      expect(texto).toContain("#00b86b");
      expect(texto).not.toContain("var(--neon-verde)");
    } finally {
      svg.remove();
    }
  });
});

describe("montarPdfGrafico", () => {
  it("gera um PDF de uma página com a imagem e a legenda", () => {
    const doc = montarPdfGrafico("Entradas × saídas", PNG_1X1, 800, 240, [
      { cor: "#00b86b", texto: "Entradas" },
      { cor: "#e8174a", texto: "Saídas" },
    ]);
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it("usa paisagem para gráfico largo e retrato para gráfico alto", () => {
    const paisagem = montarPdfGrafico("Largo", PNG_1X1, 800, 200);
    expect(paisagem.internal.pageSize.getWidth()).toBeGreaterThan(
      paisagem.internal.pageSize.getHeight(),
    );
    const retrato = montarPdfGrafico("Alto", PNG_1X1, 200, 800);
    expect(retrato.internal.pageSize.getHeight()).toBeGreaterThan(
      retrato.internal.pageSize.getWidth(),
    );
  });
});

describe("baixarGraficoPdf", () => {
  it("recusa quando não há gráfico na tela", async () => {
    await expect(baixarGraficoPdf("Teste", null)).rejects.toThrow(
      "Não encontrei o gráfico",
    );
    const div = document.createElement("div");
    await expect(baixarGraficoPdf("Teste", div)).rejects.toThrow(
      "Não encontrei o gráfico",
    );
  });
});
