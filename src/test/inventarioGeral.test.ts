/** PDF "Inventário do Estoque – Geral": preço e catálogo. Rode com: npm test */
import { describe, expect, it } from "vitest";
import { lerLinhasGeral, previaGeral } from "@/lib/inventarioGeral";
import { ehGrupoDescontinuado } from "@/lib/elegivel";

const linhas = [
  "PRODUTOS PRIMAVERA   Página:   1",
  "Inventário do Estoque - Geral   Emissão:   09/12/2026",
  "Código   Nome do Produto   UN   Fabricante   Referência   Tabela   Saldo   Saldo   Peso Total",
  "02.01 - CHÁS",
  "31   ALECRIM PRIMAVERA 05G   UN   PRIMAVERA   0,96   16.536   15.874,56   99,216",
  "421   ALFAZEMA PRIMAVERA 05G   UN   PRIMAVERA   3,00   0,00",
  "423   CHA MATE TOSTATO PRIMAVERA 10GUN   PRIMAVERA   1,50   1.762   2.643,00",
  "21 registros listados   Total Grupo >>   72.519,00   125.871,84   709",
  "01.02 - CONDIMENTOS",
  "57   ACAFRAO CUISINIER 50G   UN   PRIMAVERA   3,92   480   1.881,60   24",
];

describe("Inventário Geral", () => {
  it("lê preço, saldo geral e grupo; zero em branco vira 0; peso não vira saldo", () => {
    const { emissao, itens } = lerLinhasGeral(linhas);
    expect(emissao).toBe("09/12/2026");
    expect(itens.map((i) => [i.codigo, i.preco, i.saldoGeral, i.unidade, i.grupo])).toEqual([
      ["31", 0.96, 16536, "UN", "02.01 - CHÁS"],
      ["421", 3, 0, "UN", "02.01 - CHÁS"],
      ["423", 1.5, 1762, "UN", "02.01 - CHÁS"],
      ["57", 3.92, 480, "UN", "01.02 - CONDIMENTOS"],
    ]);
    expect(itens[2]!.nome).toBe("CHA MATE TOSTATO PRIMAVERA 10G");
  });

  it("recusa PDF que não é o Geral", () => {
    expect(() => lerLinhasGeral(["Inventário do Estoque", "Posição até 03/12/2026"])).toThrow();
  });

  it("aponta quem está no app e não no Geral", () => {
    const { itens } = lerLinhasGeral(linhas);
    const p = previaGeral(itens, {
      produtos: {
        "31": {
          codigo: "31",
          nome: "ALECRIM",
          unidade: "UN",
          saldo: 1,
          minimo: null,
          consumo: null,
          categoria: "",
        },
        "999": {
          codigo: "999",
          nome: "ANTIGO",
          unidade: "UN",
          saldo: 0,
          minimo: null,
          consumo: null,
          categoria: "",
        },
      },
      precos: {},
      descontinuados: [],
    });
    expect(p.foraDoGeral.map((x) => x.codigo)).toEqual(["999"]);
    expect(p.mudaPreco.length).toBe(4);
  });

  it("grupos de cápsulas 05.01 e 05.02 ficam de fora", () => {
    expect(ehGrupoDescontinuado("05.02 - FARINHACENOS")).toBe(true);
    expect(ehGrupoDescontinuado("05.01 - OLEOGENAS")).toBe(true);
    expect(ehGrupoDescontinuado("02.01 - CHÁS")).toBe(false);
  });
});
