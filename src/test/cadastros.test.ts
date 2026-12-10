/** Testes dos cadastros auxiliares. Rode com: npm test */
import { beforeEach, describe, expect, it } from "vitest";
import {
  alternarAtivo,
  aplicarLista,
  criarItem,
  editarItem,
  opcoes,
  previaLista,
  previaPdfFuncionarios,
} from "@/lib/cadastros";
import { getState, resetAll } from "@/lib/store";

describe("Cadastros auxiliares", () => {
  beforeEach(() => resetAll());

  it("vem com motivos, tipos e origens da especificação", () => {
    expect(getState().cadastros.motivosDevolucao.map((m) => m.nome)).toContain("Cliente recusou");
    expect(getState().cadastros.origensAvaria).toHaveLength(9);
  });

  it("código único, edita com histórico, inativa sem apagar", () => {
    const id = criarItem("enderecos", {
      codigo: "a-02-1",
      nome: "Rua A · Prédio 02 · Nível 1",
      detalhe: "",
    });
    expect(getState().cadastros.enderecos[0]!.codigo).toBe("A-02-1");
    expect(() => criarItem("enderecos", { codigo: "A-02-1", nome: "Outro", detalhe: "" })).toThrow(
      /já existe/,
    );
    editarItem("enderecos", id, { codigo: "A-02-1", nome: "Rua A · P02 · N1", detalhe: "" });
    alternarAtivo("enderecos", id, "rua desativada");
    expect(getState().cadastros.enderecos).toHaveLength(1);
    expect(opcoes("enderecos")).toHaveLength(0);
    expect(
      getState()
        .cadastros.enderecos[0]!.historico.map((h) => h.acao)
        .join("|"),
    ).toMatch(/Inativado/);
  });

  it("importa planilha: novos, atualizados e recusados", () => {
    criarItem("clientes", { codigo: "100", nome: "Mercado X", detalhe: "" });
    const p = previaLista("clientes", [
      ["Cód. Cliente", "Razão Social", "Cidade"],
      [100, "Mercado X Ltda", "Natal"],
      [200, "Atacarejo Y", "Mossoró"],
      ["", "Sem código", ""],
    ]);
    expect([p.novos.length, p.atualizados.length, p.recusados.length]).toEqual([1, 1, 1]);
    expect(aplicarLista("clientes", p)).toBe(2);
    expect(getState().cadastros.clientes.map((c) => c.nome)).toEqual([
      "Mercado X Ltda",
      "Atacarejo Y",
    ]);
  });
});

describe("Vendedor do cliente", () => {
  beforeEach(() => resetAll());
  it("a loja guarda o vendedor da base do Cronos", () => {
    const p = previaLista("clientes", [
      ["Código", "Vendedor", "Nome", "Razão Social"],
      ["C00009", "weberton", "MERCADINHO ARAUJO", "ARAUJO LTDA"],
      ["C00010", "", "LOJA SEM VENDEDOR", "LOJA LTDA"],
    ]);
    expect(p.novos[0]!.vendedor).toBe("WEBERTON");
    expect(p.novos[1]!.vendedor).toBeUndefined();
  });
});

describe("PDF de funcionários do Cronos", () => {
  it("importa somente os motoristas, sem misturar as outras funções", () => {
    const p = previaPdfFuncionarios("motoristas", [
      "Usuário Web (Portal)   Código   Nome   Tipo   t Dt.Admissão   Inativo",
      "00129   CLEYSILENE   Separador   f",
      "00135   ARNALDO BARBOSA DE ALMEIDA   Motorista   25/02/2026   f",
      "00104   JACKSON DAS CHAGAS FERREIRA   Motorista   07/01/2025   e",
      "00006   ANTONIO THIAGO BRASIL   Vendedor   13/10/2022   g",
      "101",
    ]);
    expect(p.novos).toEqual([
      { codigo: "00135", nome: "ARNALDO BARBOSA DE ALMEIDA", detalhe: "" },
      { codigo: "00104", nome: "JACKSON DAS CHAGAS FERREIRA", detalhe: "" },
    ]);
  });

  it("orienta abrir Motoristas quando o PDF é enviado em outra lista", () => {
    expect(() =>
      previaPdfFuncionarios("clientes", ["Usuário Web Código Nome Tipo"]),
    ).toThrow(/Abra a lista "Motoristas"/);
  });
});

describe("Base de clientes do Cronos (aba BASE)", () => {
  it("lê código, nome e cidade/UF, deixa inativos de fora e grava tudo de uma vez", async () => {
    const { previaLista, aplicarLista } = await import("@/lib/cadastros");
    const { getState, resetAll } = await import("@/lib/store");
    resetAll();
    const rows = [
      [
        "Código",
        "Vendedor",
        "Nome",
        "Região",
        "Tipo",
        "CGC / CPF",
        "Cidade",
        "UF",
        "Endereço",
        "Inativo",
      ],
      [
        "C02583",
        "WEBERTON",
        "SUPERMERCADO SANTA RITA",
        "",
        "",
        "12.345.678/0001-90",
        "CAICÓ",
        "RN",
        "RUA",
        "N",
      ],
      ["C00009", "", "CLIENTE ANTIGO", "", "", "", "NATAL", "RN", "", "S"],
    ];
    const p = previaLista("clientes", rows);
    expect(p.novos[0]).toEqual({
      codigo: "C02583",
      nome: "SUPERMERCADO SANTA RITA",
      detalhe: "CAICÓ/RN",
      documento: "12345678000190",
      vendedor: "WEBERTON",
    });
    expect(p.inativos).toBe(1);
    const antes = getState().cadastros.clientes.length;
    aplicarLista("clientes", p);
    const cl = getState().cadastros.clientes;
    expect(cl.length).toBe(antes + 2);
    expect(cl.find((x) => x.codigo === "C00009")?.ativo).toBe(false);
    expect(cl.find((x) => x.codigo === "C02583")?.documento).toBe("12345678000190");
  });
});
