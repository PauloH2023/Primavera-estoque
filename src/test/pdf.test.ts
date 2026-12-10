/** Testes dos PDFs padrão. Rode com: npm test */
import { describe, expect, it } from "vitest";
import {
  colunasTotais,
  montarPdfLista,
  montarPdfOcorrencia,
} from "@/lib/pdfPadrao";
import { registrarOcorrencia } from "@/lib/ocorrencias";
import { resetAll } from "@/lib/store";

describe("PDF padrão", () => {
  it("soma as colunas numéricas no rodapé (e não soma preço unitário)", () => {
    expect(
      colunasTotais(
        [
          { Código: "1", Produto: "A", Quantidade: 3, "Valor unitário": 2.5, "Valor estimado": 7.5 },
          { Código: "2", Produto: "B", Quantidade: 2, "Valor unitário": 4, "Valor estimado": 8 },
        ],
        ["Código", "Produto", "Quantidade", "Valor unitário", "Valor estimado"],
      ),
    ).toEqual({ Quantidade: 5, "Valor estimado": 15.5 });
  });

  it("não soma coluna com texto, ignora vazio e não soma lista vazia", () => {
    expect(colunasTotais([{ A: "x", B: 2 }], ["A", "B"])).toEqual({ B: 2 });
    expect(colunasTotais([{ A: 1 }, { A: "" }], ["A"])).toEqual({ A: 1 });
    expect(colunasTotais([], ["A"])).toEqual({});
    expect(colunasTotais([{ A: "só texto" }], ["A"])).toEqual({});
  });

  it("o PDF da lista traz a linha de total no rodapé", () => {
    const out = montarPdfLista("Ajustes", [
      { Código: "1", Produto: "Pimenta", Diferença: -2 },
      { Código: "2", Produto: "Sal", Diferença: 5 },
    ]).output();
    expect(out).toContain("Total");
  });
  it("gera PDF de qualquer lista (inclusive vazia)", () => {
    expect(
      montarPdfLista("Ajustes", [
        { Código: "1", Produto: "Pimenta", Diferença: -2 },
      ]).getNumberOfPages(),
    ).toBe(1);
    expect(montarPdfLista("Ajustes", []).getNumberOfPages()).toBe(1);
  });

  it("gera o PDF individual da avaria", async () => {
    resetAll();
    const o = registrarOcorrencia({
      tipo: "avaria",
      data: "2026-12-08T10:00:00.000Z",
      nf: "1",
      clienteCodigo: "",
      clienteNome: "Mercado",
      motorista: "João",
      rota: "Sul",
      origem: "Transporte",
      classificacao: "Produto molhado",
      descricao: "Saco molhado",
      lacres: [],
      papel: "",
      pedido: "",
      vendedor: "",
      nfDevolucao: "",
      boleto: "nao_aplicavel",
      recebidoPor: "",
      itens: [
        { codigo: "1", nome: "Pimenta", unidade: "UN", quantidade: 3, total: true, valorUnit: 2.6 },
      ],
      anexos: [],
    });
    expect((await montarPdfOcorrencia(o)).getNumberOfPages()).toBeGreaterThan(0);
  });

  it("o PDF individual da avaria traz o total dos itens no rodapé", async () => {
    resetAll();
    const o = registrarOcorrencia({
      tipo: "avaria",
      data: "2026-12-08T10:00:00.000Z",
      nf: "1",
      clienteCodigo: "",
      clienteNome: "Mercado",
      motorista: "João",
      rota: "Sul",
      origem: "Transporte",
      classificacao: "Produto molhado",
      descricao: "Saco molhado",
      lacres: [],
      papel: "",
      pedido: "",
      vendedor: "",
      nfDevolucao: "",
      boleto: "nao_aplicavel",
      recebidoPor: "",
      itens: [
        { codigo: "1", nome: "Pimenta", unidade: "UN", quantidade: 3, total: true, valorUnit: 2.6 },
        { codigo: "2", nome: "Sal", unidade: "UN", quantidade: 2, total: true, valorUnit: 1.1 },
      ],
      anexos: [],
    });
    // 3 × 2,60 + 2 × 1,10 = R$ 10,00 no rodapé da tabela de itens.
    // "Total" aparece 2× no corpo (coluna "Avaria" dos 2 itens) + 1× no rodapé.
    // (O "R$" sai separado do valor no fluxo bruto do jsPDF, por isso o teste
    // procura só o número.)
    const out = (await montarPdfOcorrencia(o)).output();
    expect(out.match(/Total/g)?.length).toBe(3);
    expect(out).toContain("10,00");
  });
});
