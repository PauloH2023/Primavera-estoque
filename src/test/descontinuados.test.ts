/** Produtos descontinuados saem de tudo. Rode com: npm test */
import { describe, expect, it } from "vitest";
import { DESCONTINUADOS_PADRAO, ehDescontinuado } from "@/lib/elegivel";
import { getState, resetAll, setState } from "@/lib/store";

describe("Produtos descontinuados", () => {
  it("padrão traz as 4 cápsulas e elas não ficam no estoque", () => {
    resetAll();
    expect(DESCONTINUADOS_PADRAO).toEqual(["303", "306", "312", "1064"]);
    expect(ehDescontinuado("303")).toBe(true);
    setState((s) => ({
      ...s,
      produtos: {
        "303": {
          codigo: "303",
          nome: "FARINHA DE BERINGELA",
          unidade: "UN",
          saldo: 0,
          minimo: null,
          consumo: null,
          categoria: "05.02 - FARINHACENOS",
        },
        "26": {
          codigo: "26",
          nome: "MARCELA PRIMAVERA 10G",
          unidade: "UN",
          saldo: 0,
          minimo: null,
          consumo: null,
          categoria: "02.01 - CHÁS",
        },
      },
    }));
    expect(Object.keys(getState().produtos)).toEqual(["26"]);
  });

  it("lista editável: tirar um código faz ele voltar a valer", () => {
    resetAll();
    setState((s) => ({ ...s, descontinuados: ["306"] }));
    expect(ehDescontinuado("303")).toBe(false);
    expect(ehDescontinuado("306")).toBe(true);
    setState((s) => ({ ...s, descontinuados: [...DESCONTINUADOS_PADRAO] }));
  });
});
