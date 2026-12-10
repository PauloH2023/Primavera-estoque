/**
 * Testes da ficha do produto (códigos de barras como no Cronos, conversões,
 * contagem por embalagem e multiplicador). Caso real: Pimenta do Reino em
 * Grão 20g — UN, P15, P30, P60 e FD-E (1 FD-E = 450 UN).
 * Rode com: npm test
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  aplicarFichas,
  aplicarTabelaBarras,
  converterContagem,
  embalagensDoProduto,
  fatorPadrao,
  gtinValido,
  lerLinhas,
  lerTabelaBarras,
  previaFichas,
  previaTabelaBarras,
  salvarFicha,
  separarMultiplicador,
  type DadosFicha,
} from "@/lib/fichas";
import {
  abrirConferencia,
  avisoInativo,
  contarInventarioEmbalagens,
  criarInventario,
  lerCodigo,
  lerComMultiplicador,
  registrarContagemEmbalagens,
} from "@/lib/operacao";
import { getState, resetAll, setState, type Product } from "@/lib/store";

const PIMENTA: DadosFicha = {
  codigos: [
    { codigo: "17898081730677", unid: "P60", fator: null },
    { codigo: "27898081730677", unid: "P30", fator: null },
    { codigo: "37898081730677", unid: "P15", fator: null },
    { codigo: "7898081730670", unid: "UN", fator: null },
    { codigo: "97898081730670", unid: "FD-E", fator: 450 },
  ],
  conversoes: {},
  endereco: "",
  maximo: null,
  observacao: "",
};
const prod = (unidade: string): Product => ({
  codigo: "1",
  nome: "PIMENTA DO REINO EM GRAO PRIMAVERA 20G",
  unidade,
  categoria: "",
  saldo: 900,
  minimo: null,
  consumo: null,
});
const comProduto = (unidade: string) =>
  setState((s) => ({ ...s, produtos: { "1": prod(unidade) } }));

describe("Ficha do produto (formato Cronos)", () => {
  beforeEach(() => resetAll());

  it("aceita códigos Não GTIN e deduz P15/P30/P60 pelo nome", () => {
    expect(gtinValido("7898081730670")).toBe(true);
    expect(gtinValido("97898081730670")).toBe(false); // "Não GTIN" no padrão, mas é o do fardo
    expect(fatorPadrao("P60")).toBe(60);
    expect(fatorPadrao("UN")).toBe(1);
    salvarFicha("1", PIMENTA);
    const f = getState().fichas["1"]!;
    expect(f.codigos.map((c) => `${c.unid}=${c.fator}`)).toEqual([
      "P60=60",
      "P30=30",
      "P15=15",
      "UN=1",
      "FD-E=450",
    ]);
    expect(() =>
      salvarFicha("2", {
        ...PIMENTA,
        codigos: [{ codigo: "7898081730670", unid: "UN", fator: 1 }],
      }),
    ).toThrow(/já está no produto 1/);
  });

  it("bipar o código do fardo acha o produto e a embalagem FD-E", () => {
    comProduto("UN");
    salvarFicha("1", PIMENTA);
    expect(lerCodigo("97898081730670")).toMatchObject({ embalagem: "FD-E" });
    expect(lerCodigo("37898081730677")).toMatchObject({ embalagem: "P15" });
  });

  it("converte a contagem para a unidade do sistema", () => {
    salvarFicha("1", PIMENTA);
    const f = getState().fichas["1"]!;
    expect(embalagensDoProduto("UN", f).map((e) => e.unid)).toEqual([
      "FD-E",
      "P60",
      "P30",
      "P15",
      "UN",
    ]);
    expect(converterContagem({ "FD-E": 2, P60: 1, UN: 5 }, "UN", f).total).toBe(965);
    expect(converterContagem({ "FD-E": 1, P15: 15 }, "FD-E", f).total).toBe(1.5);
    expect(converterContagem({ CX: 1 }, "UN", f).erro).toMatch(/CX/);
  });

  it("multiplicador: 150* + bipe do fardo = 150 × 450 UN", () => {
    comProduto("UN");
    salvarFicha("1", PIMENTA);
    expect(separarMultiplicador("2,5*87")).toEqual({ qtd: 2.5, codigo: "87" });
    expect(separarMultiplicador("0*87")).toBeNull();
    const r = lerComMultiplicador("150*97898081730670");
    expect(r && r.erro === null && r.qtdSistema).toBe(67500);
    expect(lerComMultiplicador("7898081730670")).toBeNull();
  });

  it("conferência e inventário somam por embalagem", () => {
    comProduto("UN");
    salvarFicha("1", PIMENTA);
    const id = abrirConferencia();
    registrarContagemEmbalagens(id, prod("UN"), { "FD-E": 1 }, true);
    expect(registrarContagemEmbalagens(id, prod("UN"), { P60: 2 }, true)).toBe(570);
    expect(getState().conferencias[0]!.itens[0]!.porEmbalagem).toEqual({ "FD-E": 1, P60: 2 });
    const inv = criarInventario("Teste", "ciclico", [prod("UN")]);
    expect(contarInventarioEmbalagens(inv, "1", "c1", { "FD-E": 2, UN: 3 })).toBe(903);
  });

  it("importa a aba Código de Barras e a Tabela de Conversão do Cronos", () => {
    const nomes = { "1": "Pimenta", "2": "Canela" };
    const cods = lerLinhas([
      ["Código", "Código de Barras", "Unid"],
      ["1", "17898081730677", "P60"],
      ["1", "97898081730670", "FD-E"],
      ["9", "7891000100103", "UN"],
    ]);
    const conv = lerLinhas([
      ["Código", "UM Final", "Fator Conversão (Qtd)", "Leitura"],
      ["1", "FD-E", 0.0022222222, "1 FD-E contém 450 UN"],
      ["2", "FD-E", 0.0041666667, ""],
    ]);
    // Planilha antiga do Cronos: uma coluna "Cód. Barras" sem Unid (deduz pelo formato)
    const antiga = lerLinhas([
      ["Inativo", "Código", "Nome do Produto", "Estoque", "Cód. Barras"],
      ["Falso", "2", "Canela", 10, "97898081730045"],
      ["Verdadeiro", "3", "Velho", 0, "7898081730021"],
    ]);
    expect(antiga.inativos).toBe(1);
    const muds = previaFichas([...cods.linhas, ...conv.linhas, ...antiga.linhas], nomes, {});
    expect(muds.filter((m) => m.tipo === "recusado")).toHaveLength(1); // produto 9 fora do cadastro
    aplicarFichas(muds, "cronos.xlsx");
    const f1 = getState().fichas["1"]!;
    expect(f1.codigos.find((c) => c.unid === "FD-E")?.fator).toBe(450);
    expect(f1.codigos.find((c) => c.unid === "P60")?.fator).toBe(60);
    const f2 = getState().fichas["2"]!;
    expect(f2.conversoes["FD-E"]).toBe(240);
    expect(f2.codigos[0]).toEqual({ codigo: "97898081730045", unid: "FD-E", fator: 240 });
  });
});

describe("Tabela de Produtos Cód. Barras (mantém inativos)", () => {
  beforeEach(() => resetAll());

  const PLANILHA = [
    ["Inativo", "Código", "Nome do Produto", "Estoque", "Cód. Barras"],
    ["Falso", "1", "PIMENTA DO REINO EM GRAO PRIMAVERA 20G", 9946, "97898081730670"],
    ["Falso", "2", "PIMENTA DO REINO EM PO PRIMAVERA 20G", 5301, "7898081730021"],
    ["Verdadeiro", "3", "PRODUTO VELHO", 0, "7890000001815 "], // espaço no final
    ["Verdadeiro", "409", "PRODUÇÃO KG", 0, "7890000040910 KG"], // " KG" no final
    [null, "216", null, null, null], // linha em branco
    ["Falso", "4", "SEM BARRAS", 10, ""],
    ["Falso", "5", "DUPLICADO", 1, "97898081730670"], // código do produto 1
  ];
  const comProdutos = () =>
    setState((s) => ({
      ...s,
      produtos: {
        "1": prod("UN"),
        "2": {
          codigo: "2",
          nome: "PIMENTA DO REINO EM PO PRIMAVERA 20G",
          unidade: "UN",
          categoria: "",
          saldo: 100,
          minimo: null,
          consumo: null,
        },
      },
    }));
  const previa = () => {
    const { linhas, ignoradas } = lerTabelaBarras(PLANILHA);
    return previaTabelaBarras(
      "tabela.xlsx",
      linhas,
      ignoradas,
      getState().produtos,
      getState().fichas,
      getState().inativos,
    );
  };

  it("lê a planilha, tira espaços e ignora a linha em branco", () => {
    const { linhas, ignoradas } = lerTabelaBarras(PLANILHA);
    expect(ignoradas).toBe(1);
    expect(linhas.map((l) => l.codigo)).toEqual(["1", "2", "3", "409", "4", "5"]);
    expect(linhas.find((l) => l.codigo === "3")!.barras).toBe("7890000001815");
    expect(linhas.find((l) => l.codigo === "409")!.barras).toBe("7890000040910");
    expect(linhas.find((l) => l.codigo === "3")!.inativo).toBe(true);
    expect(linhas.find((l) => l.codigo === "1")!.inativo).toBe(false);
  });

  it("importa tudo, mantém inativos e não mexe no estoque", () => {
    comProdutos();
    const p = previa();
    expect(p.novos).toBe(4);
    expect(p.jaEstavam).toBe(0);
    expect(p.inativos).toBe(2);
    expect(p.semCadastro.map((x) => x.codigo)).toEqual(["3", "409", "4", "5"]);
    expect(p.recusados).toHaveLength(2); // 4 sem barras, 5 duplicado
    aplicarTabelaBarras(p);
    // Estoque intacto: a planilha é só para os códigos
    expect(getState().produtos["1"]!.saldo).toBe(900);
    expect(getState().produtos["2"]!.saldo).toBe(100);
    // Códigos registrados, inclusive dos inativos
    expect(getState().fichas["1"]!.codigos[0]).toEqual({
      codigo: "97898081730670",
      unid: "FD-E",
      fator: null,
    });
    expect(getState().fichas["2"]!.codigos[0]).toEqual({
      codigo: "7898081730021",
      unid: "UN",
      fator: 1,
    });
    expect(getState().fichas["3"]!.codigos[0]!.codigo).toBe("7890000001815");
    expect(getState().fichas["409"]!.codigos[0]).toEqual({
      codigo: "7890000040910",
      unid: "UN",
      fator: 1,
    });
    // Inativos marcados, importação registrada
    expect(getState().inativos).toEqual(["3", "409"]);
    expect(getState().importacoes[0]!.tipo).toMatch(/Códigos de barras/);
  });

  it("reimportar não duplica e reativa quem voltou", () => {
    comProdutos();
    aplicarTabelaBarras(previa());
    const { linhas, ignoradas } = lerTabelaBarras([
      ["Inativo", "Código", "Nome do Produto", "Estoque", "Cód. Barras"],
      ["Falso", "3", "PRODUTO VELHO", 0, "7890000001815"], // era inativo, agora ativo
      ["Falso", "1", "PIMENTA DO REINO EM GRAO PRIMAVERA 20G", 1, "97898081730670"], // igual
    ]);
    const p = previaTabelaBarras(
      "tabela2.xlsx",
      linhas,
      ignoradas,
      getState().produtos,
      getState().fichas,
      getState().inativos,
    );
    expect(p.jaEstavam).toBe(2);
    expect(p.novos).toBe(0);
    expect(p.reativados).toBe(1);
    aplicarTabelaBarras(p);
    expect(getState().inativos).toEqual(["409"]);
    expect(getState().fichas["1"]!.codigos).toHaveLength(1);
  });

  it("bipar código de produto inativo avisa", () => {
    comProduto("UN");
    salvarFicha("1", PIMENTA);
    setState((s) => ({ ...s, inativos: ["1"] }));
    expect(lerCodigo("97898081730670")?.inativo).toBe(true);
    expect(avisoInativo("97898081730670")).toMatch(/inativo/);
    expect(lerCodigo("7898081730670")?.inativo).toBe(true);
    setState((s) => ({ ...s, inativos: [] }));
    expect(lerCodigo("97898081730670")?.inativo).toBe(false);
    expect(avisoInativo("97898081730670")).toBeNull();
  });

  it("avisa mesmo quando o produto inativo não está no cadastro", () => {
    salvarFicha("99", {
      codigos: [{ codigo: "7890000001815", unid: "UN", fator: 1 }],
      conversoes: {},
      endereco: "",
      maximo: null,
      observacao: "",
    });
    setState((s) => ({ ...s, inativos: ["99"] }));
    expect(lerCodigo("7890000001815")).toBeNull();
    expect(avisoInativo("7890000001815")).toMatch(/produto 99.*inativo/);
  });
});
