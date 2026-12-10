/** Importação de planilha (formato do Cronos). Rode com: npm test */
import { describe, expect, it } from "vitest";
import { autoMap, validate, type Parsed } from "@/lib/importer";
import { getState } from "@/lib/store";

describe("Importação da planilha do Cronos", () => {
  const headers = [
    "ID",
    "Código",
    "Nome do Produto",
    "Unidade",
    "Estoque",
    "Status Produto",
    "Tipo do Produto",
  ];
  const p: Parsed = {
    fileName: "XLSX_Grid_PRODUTO.xlsx",
    headers,
    headerRow: 0,
    rows: [
      [1, "1", "PIMENTA 20G", "UN", 10609, "Normal", "Mercadoria"],
      [2, "2", "CANELA 10G", "UN", "", "Normal", "Mercadoria"],
      [3, "3", "ANTIGO", "UN", 5, "Inativo", "Mercadoria"],
      [4, "4", "CADEIRA", "UN", 2, "Normal", "Consumo"],
      [5, "5", "SACO PLÁSTICO", "UN", 900, "Normal", "Matéria-Prima"],
    ],
  };

  it("reconhece 'Nome do Produto', aceita estoque em branco como 0 e ignora inativos", () => {
    const m = autoMap(headers);
    expect(m.nome).toBe(2);
    const v = validate(p, m, getState());
    expect(v.issues).toEqual([]);
    expect(v.validos.map((x) => [x.codigo, x.saldo])).toEqual([
      ["1", 10609],
      ["2", 0],
    ]);
    expect(v.avisos.map((a) => a.problema).join("|")).toMatch(/inativo.*ignorado/);
    expect(v.avisos.map((a) => a.problema).join("|")).toMatch(/2 item\(ns\) de consumo/);
  });
});
