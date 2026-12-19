import { beforeEach, describe, expect, it } from "vitest";
import { buscarPorCodigoBarras, sugerirProdutos } from "@/lib/buscaProduto";
import { salvarFicha } from "@/lib/fichas";
import { resetAll, setState, type Product } from "@/lib/store";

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

describe("busca por código de barras e inativos", () => {
  beforeEach(() => resetAll());

  const comFicha = () => {
    setState((s) => ({ ...s, produtos: { "1": lista[0]!, "2": lista[1]! } }));
    salvarFicha("1", {
      codigos: [{ codigo: "7890000001815", unid: "UN", fator: 1 }],
      conversoes: {},
      endereco: "",
      maximo: null,
      observacao: "",
    });
  };

  it("bipar o código acha o produto", () => {
    comFicha();
    expect(buscarPorCodigoBarras("7890000001815")?.produto.codigo).toBe("1");
    expect(buscarPorCodigoBarras("7890000001815 ")?.produto.codigo).toBe("1"); // espaço no final
    expect(buscarPorCodigoBarras("7890000001816")).toBeNull();
    expect(buscarPorCodigoBarras("123")).toBeNull();
  });

  it("inativo some das sugestões e da busca por barras", () => {
    comFicha();
    setState((s) => ({ ...s, inativos: ["1"] }));
    expect(sugerirProdutos(lista, "temp")).toEqual([]);
    expect(buscarPorCodigoBarras("7890000001815")).toBeNull();
    expect(sugerirProdutos(lista, "ore").map((x) => x.codigo)).toEqual(["2", "4"]);
  });
});
