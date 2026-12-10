/** Mínimo da Tabela de Referência vale quando o produto veio sem mínimo. Rode com: npm test */
import { describe, expect, it } from "vitest";
import { analyze, defaultRules, type Product } from "@/lib/store";

const base: Product = {
  codigo: "87",
  nome: "ACAFRAO PRIMAVERA 10G",
  unidade: "UN",
  saldo: 100,
  minimo: null,
  consumo: 50,
  categoria: "01.02 - CONDIMENTOS",
};

describe("Mínimo da Tabela de Referência", () => {
  it("produto sem mínimo (vindo do Importar Chronos) usa o da tabela e entra em 'abaixo do mínimo'", () => {
    const a = analyze(base, defaultRules);
    expect(a.minimo).toBe(26421);
    expect(a.abaixoMinimo).toBe(true);
  });
  it("mínimo próprio do produto continua valendo", () => {
    expect(analyze({ ...base, minimo: 10 }, defaultRules).abaixoMinimo).toBe(false);
  });
});
