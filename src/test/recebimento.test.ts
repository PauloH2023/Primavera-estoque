/** Ficha de recebimento (Produção → Estoque). Rode com: npm test */
import { beforeEach, describe, expect, it } from "vitest";
import {
  abrirFicha,
  definirFator,
  finalizarFicha,
  marcarLancada,
  palletsFicha,
  pendenciasFicha,
  recebimentosPorDia,
  somarItem,
  totalItem,
} from "@/lib/recebimento";
import { atividadesDoMes, mesAtual } from "@/lib/registro";
import { getState, resetAll, setState, type Product } from "@/lib/store";

const curry: Product = {
  codigo: "70",
  nome: "CURRY PRIMAVERA 10G",
  unidade: "UN",
  saldo: 0,
  minimo: null,
  consumo: null,
  categoria: "01.01 - ESPECIARIAS",
};

describe("Ficha de recebimento", () => {
  beforeEach(() => {
    resetAll();
    setState((s) => ({ ...s, produtos: { "70": curry } }));
  });

  it("soma FD/PCT/UN em unidades, pedindo a conversão que falta", () => {
    const id = abrirFicha("Manhã");
    somarItem(id, curry, { FD: 12, PCT: 10, UN: 11 });
    const f = () => getState().recebimentos.find((x) => x.id === id)!;
    expect(totalItem(f().itens[0]!)).toEqual({ total: null, faltam: ["FD", "PCT"] });
    expect(pendenciasFicha(f()).join()).toMatch(/quantas UN tem 1 FD/);
    expect(definirFator("70", "FD", 450)).toBeNull();
    expect(definirFator("70", "PCT", 15)).toBeNull();
    expect(totalItem(f().itens[0]!).total).toBe(12 * 450 + 10 * 15 + 11);
    expect(finalizarFicha(id)).toBeNull();
    expect(f().status).toBe("finalizada");
    expect(f().itens[0]!.totalUN).toBe(5561);
    marcarLancada(id);
    expect(f().status).toBe("lancada");
    const atv = atividadesDoMes(getState(), mesAtual()).filter((a) => a.documento === f().numero);
    expect(atv.map((a) => a.tipo).sort()).toEqual(["Lançamento no Chronos", "Produção → Estoque"]);
  });

  it("pallets por produto somam na ficha e no gráfico do dia", () => {
    const id = abrirFicha();
    somarItem(id, curry, { UN: 100 }, 3);
    somarItem(id, curry, { UN: 50 }, 2);
    const f = () => getState().recebimentos.find((x) => x.id === id)!;
    expect(palletsFicha(f())).toBe(5);
    expect(finalizarFicha(id)).toBeNull();
    const hoje = recebimentosPorDia(getState().recebimentos).at(-1)!;
    expect(hoje).toMatchObject({ pallets: 5, unidades: 150, fichas: 1 });
  });

  it("mesma linha soma de novo (bipe +1) e só uma ficha aberta por vez", () => {
    const id = abrirFicha();
    expect(abrirFicha()).toBe(id);
    somarItem(id, curry, { UN: 1 });
    somarItem(id, curry, { UN: 1 });
    const f = getState().recebimentos[0]!;
    expect(f.itens).toHaveLength(1);
    expect(f.itens[0]!.qtd.UN).toBe(2);
    expect(f.numero).toMatch(/^FR-\d{4}-0001$/);
  });
});
