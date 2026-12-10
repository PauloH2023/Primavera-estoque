/** Gráficos do Painel: só UN, críticos e risco de ruptura. Rode com: npm test */
import { describe, expect, it } from "vitest";
import { ehUN, rupturaUN, situacaoUN } from "@/lib/painel";
import type { Analysis } from "@/lib/store";

const p = (o: Partial<Analysis>): Analysis =>
  ({
    codigo: "1",
    nome: "PRODUTO",
    unidade: "UN",
    saldo: 10,
    minimo: null,
    consumo: 1,
    categoria: "",
    cobertura: 10,
    negativo: false,
    zerado: false,
    abaixoMinimo: false,
    diferencaMinimo: null,
    coberturaNivel: null,
    risco: "nenhum",
    score: 0,
    level: "normal",
    motivos: [],
    acao: "",
    ...o,
  }) as Analysis;

describe("Painel — regra só UN", () => {
  it("reconhece UN/UND e recusa KG, CX", () => {
    expect([ehUN("UN"), ehUN("und"), ehUN("KG"), ehUN("CX")]).toEqual([true, true, false, false]);
  });

  it("ruptura: só quem ainda tem estoque, do menor para o maior número de dias; ignora KG, em falta e folgados", () => {
    const a = [
      p({ codigo: "A", saldo: 50, cobertura: 12.7 }), // atenção (≤ 15)
      p({ codigo: "B", saldo: 0, zerado: true, cobertura: 0 }), // em falta
      p({ codigo: "C", saldo: 5, cobertura: 4.9 }), // crítico (≤ 6)
      p({ codigo: "D", saldo: 0, zerado: true, unidade: "KG" }), // KG: fora
      p({ codigo: "E", saldo: 900, cobertura: 90 }), // folgado: fora
    ];
    const r = rupturaUN(a, { critico: 6, atencao: 15 });
    expect(r.map((x) => [x.codigo, x.gravidade, x.dias])).toEqual([
      ["C", "critico", 4],
      ["A", "atencao", 12],
    ]);
  });

  it("situação conta só UN", () => {
    const s = situacaoUN([
      p({ saldo: -2, negativo: true }),
      p({ saldo: 0, zerado: true }),
      p({ saldo: 0, zerado: true, unidade: "KG" }),
      p({ saldo: 3, minimo: 10, abaixoMinimo: true }),
    ]);
    expect(s.map((x) => x.produtos)).toEqual([1, 1, 1]);
  });
});
