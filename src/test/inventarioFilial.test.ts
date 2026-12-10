/** Inventário do Estoque (por filial): modelo antigo e modelo com Saldo Financeiro. */
import { describe, expect, it } from "vitest";
import { lerLinhasCronos } from "@/lib/analise/leitura";

const cab = (financeiro: boolean) => [
  "PRODUTOS PRIMAVERA",
  "Inventário do Estoque - Por Filial",
  "PRODUTOS PRIMAVERA - RN / VENDA   Todos os Grupos   Posição até 09/12/2026",
  `Código   Nome do Produto   UN   Fabricante   Local   Tabela 2026   Pedido   Saldo${financeiro ? "   Saldo" : ""}`,
  "02.01 - CHÁS",
];
const saldos = (linhas: string[]) =>
  (
    lerLinhasCronos(linhas, "Inventario_do_Estoque.pdf") as {
      itens: { codigo: string; saldo: number }[];
    }
  ).itens.map((i) => [i.codigo, i.saldo]);

describe("Inventário do Estoque por filial", () => {
  it("modelo antigo (só Saldo Físico)", () => {
    expect(
      saldos([
        ...cab(false),
        "31   ALECRIM PRIMAVERA 05G   UN   PRIMAVERA   0,96   16.866",
        "421   ALFAZEMA PRIMAVERA 05G   UN   PRIMAVERA   3,00   0",
      ]),
    ).toEqual([
      ["31", 16866],
      ["421", 0],
    ]);
  });
  it("modelo novo (Saldo Físico + Saldo Financeiro): o saldo é o físico, não o R$", () => {
    expect(
      saldos([
        ...cab(true),
        "31   ALECRIM PRIMAVERA 05G   UN   PRIMAVERA   0,96   16.536   15.874,56",
        "421   ALFAZEMA PRIMAVERA 05G   UN   PRIMAVERA   3,00   0   0,00",
      ]),
    ).toEqual([
      ["31", 16536],
      ["421", 0],
    ]);
  });
});
