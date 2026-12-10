import { describe, expect, it } from "vitest";
import { sugerirProdutos } from "@/lib/buscaProduto";
import type { Product } from "@/lib/store";

const p = (codigo: string, nome: string) => ({ codigo, nome, unidade: "UN" }) as Product;
const lista = [p("1", "TEMPERO BAIANO 50G"), p("2", "ORÉGANO 10G"), p("3", "PIMENTA DO REINO"), p("4", "CHÁ DE ORÉGANO")];

describe("busca de produto por nome", () => {
  it("'temp' traz os temperos", () => {
    expect(sugerirProdutos(lista, "temp").map((x) => x.codigo)).toEqual(["1"]);
  });
  it("'ore' ignora acento e traz tudo com orégano, começando pelo nome", () => {
    expect(sugerirProdutos(lista, "ore").map((x) => x.codigo)).toEqual(["2", "4"]);
  });
  it("código numérico bipado não abre sugestões", () => {
    expect(sugerirProdutos(lista, "123")).toEqual([]);
  });
});
