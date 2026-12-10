/** Testes dos PDFs padrão. Rode com: npm test */
import { describe, expect, it } from "vitest";
import { montarPdfLista, montarPdfOcorrencia } from "@/lib/pdfPadrao";
import { registrarOcorrencia } from "@/lib/ocorrencias";
import { resetAll } from "@/lib/store";

describe("PDF padrão", () => {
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
});
