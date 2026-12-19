/**
 * Testes do cadastro manual de produto.
 * Rode com: npm test
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  cadastrarProdutoManual,
  termoInicial,
  validarProdutoManual,
  type DadosProdutoManual,
} from "@/lib/cadastroManual";
import { sugerirProdutos } from "@/lib/buscaProduto";
import { lerCodigo } from "@/lib/operacao";
import { getState, resetAll, setState, type Product } from "@/lib/store";

const base: DadosProdutoManual = {
  codigo: "9001",
  nome: "Pimenta do Reino 20g",
  unidade: "UN",
  grupo: "01.01 Temperos",
  preco: 12.5,
  gtin: "7898081730001",
};

const existente: Product = {
  codigo: "1001",
  nome: "Água 500ml",
  unidade: "CX",
  categoria: "Bebidas",
  saldo: 100,
  minimo: 20,
  consumo: 10,
};

beforeEach(() => {
  localStorage.clear();
  resetAll();
  setState((s) => ({ ...s, produtos: { [existente.codigo]: existente } }));
});

describe("termoInicial", () => {
  it("só números vira código", () => {
    expect(termoInicial("9001")).toEqual({ codigo: "9001", nome: "" });
  });
  it("tira o multiplicador do bipe (150*123 → 123)", () => {
    expect(termoInicial("150*9001")).toEqual({ codigo: "9001", nome: "" });
  });
  it("letras viram nome", () => {
    expect(termoInicial("pimenta do reino")).toEqual({ codigo: "", nome: "pimenta do reino" });
  });
  it("termo vazio não pré-preenche nada", () => {
    expect(termoInicial("")).toEqual({ codigo: "", nome: "" });
  });
});

describe("validarProdutoManual", () => {
  it("aceita dados completos", () => {
    expect(validarProdutoManual(base)).toBeNull();
  });
  it("aceita só o obrigatório (código, nome, unidade)", () => {
    expect(
      validarProdutoManual({ codigo: "9002", nome: "Sal 1kg", unidade: "PCT", grupo: "", preco: null, gtin: "" }),
    ).toBeNull();
  });
  it("exige código", () => {
    expect(validarProdutoManual({ ...base, codigo: "  " })).toMatch(/código/i);
  });
  it("exige nome", () => {
    expect(validarProdutoManual({ ...base, nome: "" })).toMatch(/nome/i);
  });
  it("exige unidade", () => {
    expect(validarProdutoManual({ ...base, unidade: "" })).toMatch(/unidade/i);
  });
  it("recusa código que já existe", () => {
    expect(validarProdutoManual({ ...base, codigo: "1001" })).toMatch(/já existe/);
  });
  it("recusa unidade KG (regra do app)", () => {
    expect(validarProdutoManual({ ...base, unidade: "KG" })).toMatch(/KG/);
  });
  it("recusa grupo de material (99.02 embalagens)", () => {
    expect(validarProdutoManual({ ...base, grupo: "99.02 Embalagens" })).toMatch(/material/);
  });
  it("recusa grupo descontinuado (05.01)", () => {
    expect(validarProdutoManual({ ...base, grupo: "05.01 Oleogenas" })).toMatch(/descontinuado/);
  });
  it("recusa código descontinuado", () => {
    expect(validarProdutoManual({ ...base, codigo: "303" })).toMatch(/descontinuado/);
  });
  it("recusa preço negativo", () => {
    expect(validarProdutoManual({ ...base, preco: -1 })).toMatch(/Preço/);
  });
  it("recusa código de barras com menos de 6 dígitos", () => {
    expect(validarProdutoManual({ ...base, gtin: "12345" })).toMatch(/código de barras/i);
  });
  it("recusa código de barras que já é de outro produto", () => {
    expect(cadastrarProdutoManual(base)).toHaveProperty("produto");
    expect(validarProdutoManual({ ...base, codigo: "9002", gtin: "7898081730001" })).toMatch(
      /já é do produto 9001/,
    );
  });
});

describe("cadastrarProdutoManual", () => {
  it("grava o produto na base com saldo 0 e preço", () => {
    const r = cadastrarProdutoManual(base);
    expect("produto" in r && r.produto.codigo).toBe("9001");
    const p = getState().produtos["9001"]!;
    expect(p.nome).toBe("Pimenta do Reino 20g");
    expect(p.unidade).toBe("UN");
    expect(p.categoria).toBe("01.01 Temperos");
    expect(p.saldo).toBe(0);
    expect(p.preco).toBe(12.5);
    expect(getState().precos["9001"]).toBe(12.5);
  });
  it("não some no setState (passa na regra de elegibilidade)", () => {
    cadastrarProdutoManual(base);
    setState((s) => ({ ...s })); // salva de novo: o filtro roda outra vez
    expect(getState().produtos["9001"]).toBeDefined();
  });
  it("depois de cadastrar, bipar o código acha o produto", () => {
    cadastrarProdutoManual(base);
    expect(lerCodigo("9001")?.produto.nome).toBe("Pimenta do Reino 20g");
  });
  it("depois de cadastrar, bipar o código de barras acha o produto", () => {
    cadastrarProdutoManual(base);
    const lido = lerCodigo("7898081730001");
    expect(lido?.produto.codigo).toBe("9001");
    expect(lido?.embalagem).toBe("UN");
  });
  it("depois de cadastrar, a busca por nome acha o produto", () => {
    cadastrarProdutoManual(base);
    expect(sugerirProdutos(Object.values(getState().produtos), "pimenta").map((p) => p.codigo)).toContain(
      "9001",
    );
  });
  it("sem GTIN não cria ficha", () => {
    cadastrarProdutoManual({ ...base, gtin: "" });
    expect(getState().fichas["9001"]).toBeUndefined();
  });
  it("não cadastra duas vezes o mesmo código", () => {
    expect(cadastrarProdutoManual(base)).toHaveProperty("produto");
    const r2 = cadastrarProdutoManual(base);
    expect("erro" in r2 && r2.erro).toMatch(/já existe/);
    expect(Object.keys(getState().produtos)).toHaveLength(2);
  });
  it("normaliza a unidade (un → UN)", () => {
    const r = cadastrarProdutoManual({ ...base, unidade: "un" });
    expect("produto" in r && r.produto.unidade).toBe("UN");
  });
});
