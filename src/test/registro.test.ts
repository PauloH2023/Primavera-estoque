/**
 * Testes do Registro do Mês.
 * Rode com:  npm test
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  alternarSituacao,
  atividadesDoMes,
  cancelarRegistro,
  criarRegistro,
  editarRegistro,
  montarPdfMes,
  reabrirRegistro,
  resumoPorTipo,
  validarRegistro,
  type DadosRegistro,
} from "@/lib/registro";
import { criarAjusteManual, moverAjuste } from "@/lib/operacao";
import { getState, resetAll, type Product } from "@/lib/store";

const base: DadosRegistro = {
  data: "2026-12-05",
  tipo: "Lançamento no Chronos",
  codigo: "1001",
  produto: "Água 500ml",
  unidade: "CX",
  quantidade: 10,
  documento: "NF 123",
  descricao: "Lancei a entrada",
  situacao: "feito",
};

describe("Registro do Mês", () => {
  beforeEach(() => resetAll());

  it("cria anotação manual e aparece no mês certo", () => {
    criarRegistro(base);
    criarRegistro({ ...base, data: "2026-11-30" });
    expect(atividadesDoMes(getState(), "2026-12")).toHaveLength(1);
    expect(atividadesDoMes(getState(), "2026-11")).toHaveLength(1);
  });

  it("exige ao menos descrição, documento ou produto", () => {
    expect(validarRegistro({ ...base, produto: "", documento: "", descricao: " " })).toBeTruthy();
    expect(() => criarRegistro({ ...base, data: "" })).toThrow();
  });

  it("edita guardando no histórico e alterna feito/pendente", () => {
    const id = criarRegistro(base);
    editarRegistro(id, { ...base, documento: "NF 124" });
    alternarSituacao(id);
    const r = getState().registros[0]!;
    expect(r.documento).toBe("NF 124");
    expect(r.situacao).toBe("pendente");
    expect(r.historico.map((h) => h.acao).join("|")).toContain("NF 124");
  });

  it("cancela com motivo (não apaga) e fica fora do resumo", () => {
    const id = criarRegistro(base);
    expect(() => cancelarRegistro(id, " ")).toThrow();
    cancelarRegistro(id, "lançado em duplicidade");
    expect(getState().registros).toHaveLength(1);
    expect(resumoPorTipo(atividadesDoMes(getState(), "2026-12"))).toHaveLength(0);
    reabrirRegistro(id);
    expect(getState().registros[0]!.situacao).toBe("pendente");
  });

  it("junta o lançamento de ajuste feito pelo app", () => {
    const p: Product = {
      codigo: "1",
      nome: "Suco",
      unidade: "CX",
      categoria: "",
      saldo: 10,
      minimo: null,
      consumo: null,
    };
    criarAjusteManual(p, 8, "Avaria", "");
    const id = getState().ajustes[0]!.id;
    moverAjuste(id, "aprovado");
    moverAjuste(id, "lancado");
    const d = new Date();
    const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const tipos = atividadesDoMes(getState(), mes).map((a) => a.tipo);
    expect(tipos).toContain("Lançamento no Chronos");
    expect(tipos).toContain("Ajuste");
  });

  it("monta o PDF do mês sem erro", () => {
    criarRegistro(base);
    const doc = montarPdfMes(getState(), "2026-12");
    expect(doc.getNumberOfPages()).toBeGreaterThan(0);
  });
});
