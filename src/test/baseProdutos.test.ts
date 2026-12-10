import { describe, expect, it } from "vitest";
import { previaBase } from "@/lib/baseProdutos";
import { previaLista } from "@/lib/cadastros";

const head = ["ID", "Código", "Nome do Produto", "Grupo", "Tabela 2026", "Unidade", "Estoque", "Tipo do Produto", "Cód. Barras"];

describe("base de produtos do Cronos", () => {
  it("só entra mercadoria, com nome, grupo, preço e código de barras", () => {
    const p = previaBase("x.xlsx", [
      head,
      [1, "1", "PIMENTA DO REINO 20G", "CONDIMENTOS", 2.6, "UN", 10609, "Mercadoria", "97898081730670"],
      [2, "900", "SACO PLASTICO", "EMBALAGEM", 0, "UN", 50, "Consumo", ""],
    ]);
    expect(p.novos.map((x) => x.nome)).toEqual(["PIMENTA DO REINO 20G"]);
    expect(p.novos[0]!.saldo).toBe(10609);
    expect(p.novos[0]!.preco).toBe(2.6);
    expect(p.barras["1"]).toBe("97898081730670");
    expect(p.fora).toBe(1);
  });
});

describe("clientes do Cronos", () => {
  it("Razão Social é o nome; coluna Nome vira fantasia quando diferente", () => {
    const p = previaLista("clientes", [
      ["Código", "Nome", "CGC / CPF", "Cidade", "UF", "Razão Social", "Inativo"],
      ["C00010", "MERCADINHO SOL", "35649953000160", "NATAL", "RN", "SOL COMERCIO LTDA", "N"],
    ]);
    expect(p.novos[0]!.nome).toBe("SOL COMERCIO LTDA");
    expect(p.novos[0]!.fantasia).toBe("MERCADINHO SOL");
    expect(p.novos[0]!.documento).toBe("35649953000160");
  });
});
