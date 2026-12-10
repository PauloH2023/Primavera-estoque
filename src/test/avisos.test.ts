/** Testes da Central de notificações. Rode com: npm test */
import { beforeEach, describe, expect, it } from "vitest";
import { listarAvisos } from "@/lib/avisos";
import { criarAjusteManual } from "@/lib/operacao";
import { getState, resetAll, setState, type Product } from "@/lib/store";

const p: Product = {
  codigo: "1",
  nome: "Suco",
  unidade: "CX",
  categoria: "",
  saldo: -2,
  minimo: null,
  consumo: null,
};

describe("Central de notificações", () => {
  beforeEach(() => resetAll());

  it("avisa quando não há dados", () => {
    expect(listarAvisos(getState()).map((a) => a.id)).toEqual(["sem-dados"]);
  });

  it("negativo vem primeiro e ajuste pendente aparece", () => {
    setState((s) => ({ ...s, produtos: { "1": p }, ultimaAtualizacao: new Date().toISOString() }));
    criarAjusteManual(p, 0, "Avaria", "");
    const ids = listarAvisos(getState()).map((a) => a.id);
    expect(ids[0]).toBe("negativos");
    expect(ids).toContain("ajustes-pendentes");
    expect(ids).not.toContain("sem-dados");
  });

  it("avisa dados desatualizados", () => {
    const velho = new Date(Date.now() - 1000 * 3600 * 1000).toISOString();
    setState((s) => ({ ...s, produtos: { "1": { ...p, saldo: 5 } }, ultimaAtualizacao: velho }));
    expect(listarAvisos(getState()).map((a) => a.id)).toEqual(["desatualizado"]);
  });
});
