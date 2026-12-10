/**
 * Testes automáticos dos módulos operacionais.
 * Rode com:  npm test
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  abrirConferencia,
  avancarInventario,
  avancarPallet,
  criarInventario,
  criarPallet,
  contarInventario,
  finalizarConferencia,
  moverAjuste,
  registrarContagem,
  sugestaoFinal,
} from "@/lib/operacao";
import { getState, resetAll, setState, type Product } from "@/lib/store";

const agua: Product = {
  codigo: "1001",
  nome: "Água 500ml",
  unidade: "CX",
  categoria: "Bebidas",
  saldo: 100,
  minimo: 20,
  consumo: 10,
  curva: "A",
};
const suco: Product = {
  codigo: "1002",
  nome: "Suco 1L",
  unidade: "CX",
  categoria: "Bebidas",
  saldo: 50,
  minimo: 10,
  consumo: 5,
  curva: "B",
};

beforeEach(() => {
  localStorage.clear();
  resetAll();
  setState((s) => ({ ...s, produtos: { [agua.codigo]: agua, [suco.codigo]: suco } }));
});

describe("Conferência → Ajustes", () => {
  it("gera ajuste pendente só para itens com diferença", () => {
    const id = abrirConferencia();
    registrarContagem(id, agua, 97);
    registrarContagem(id, suco, 50);
    expect(finalizarConferencia(id, "teste")).toBe(1);
    const aj = getState().ajustes[0]!;
    expect(aj.diferenca).toBe(-3);
    expect(aj.status).toBe("pendente");
  });

  it("modo bipagem soma as leituras", () => {
    const id = abrirConferencia();
    registrarContagem(id, agua, 1, true);
    registrarContagem(id, agua, 1, true);
    expect(getState().conferencias[0]!.itens[0]!.fisico).toBe(2);
  });

  it("registra histórico ao aprovar e lançar", () => {
    const id = abrirConferencia();
    registrarContagem(id, agua, 90);
    finalizarConferencia(id, "");
    const aj = getState().ajustes[0]!;
    moverAjuste(aj.id, "aprovado", { motivo: "Avaria" });
    moverAjuste(aj.id, "lancado");
    const fim = getState().ajustes[0]!;
    expect(fim.status).toBe("lancado");
    expect(fim.motivo).toBe("Avaria");
    expect(fim.historico).toHaveLength(3);
  });
});

describe("Produção → Estoque", () => {
  it("cria ajuste quando a contagem do pallet difere da produção", () => {
    criarPallet({ etiqueta: "PL1", produto: agua, quantidade: 40, lote: "L1", turno: "1º turno" });
    const id = getState().pallets[0]!.id;
    avancarPallet(id); // recebido
    avancarPallet(id, "", 38); // conferido
    expect(getState().pallets[0]!.status).toBe("conferido");
    expect(getState().ajustes[0]!.origem).toBe("producao");
  });
});

describe("Inventário", () => {
  it("sugestão final segue as regras de conciliação", () => {
    const base = { codigo: "x", nome: "x", unidade: "UN", sistema: 10, final: null };
    expect(sugestaoFinal({ ...base, c1: 10, c2: null })).toBe(10);
    expect(sugestaoFinal({ ...base, c1: 8, c2: 8 })).toBe(8);
    expect(sugestaoFinal({ ...base, c1: 8, c2: 10 })).toBe(10);
    expect(sugestaoFinal({ ...base, c1: 8, c2: 9 })).toBeNull();
  });

  it("fluxo completo gera ajuste da diferença confirmada", () => {
    const id = criarInventario("Teste", "ciclico", [agua, suco]);
    contarInventario(id, "1001", "c1", 95);
    contarInventario(id, "1002", "c1", 50);
    avancarInventario(id); // → 2ª contagem
    expect(getState().inventarios[0]!.etapa).toBe("contagem2");
    contarInventario(id, "1001", "c2", 95);
    avancarInventario(id); // → conciliação
    expect(getState().inventarios[0]!.itens.find((i) => i.codigo === "1001")!.final).toBe(95);
    expect(avancarInventario(id)).toBe(1); // → finalizado, 1 ajuste
  });
});
