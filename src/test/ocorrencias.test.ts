/** Testes de Avarias (ocorrências). Rode com: npm test */
import { beforeEach, describe, expect, it } from "vitest";
import {
  anotar,
  mudarStatus,
  proximoNumero,
  registrarOcorrencia,
  validarOcorrencia,
  valorEstimado,
  valorItem,
  type DadosOcorrencia,
} from "@/lib/ocorrencias";
import { listarAvisos } from "@/lib/avisos";
import { atividadesDoMes } from "@/lib/registro";
import { getState, resetAll } from "@/lib/store";
import { acharLacre, acharPapel, conferirLacre, incluirLacre, novoLacre } from "@/lib/ocorrencias";
import { avariasDoPeriodo, montarRelatorioAvarias, resumoAvarias } from "@/lib/relatorioAvarias";

const base: DadosOcorrencia = {
  tipo: "avaria",
  data: "2026-12-08T10:00:00.000Z",
  nf: "12345",
  clienteCodigo: "100",
  clienteNome: "Mercado X",
  motorista: "João",
  rota: "Natal Sul",
  origem: "Transporte",
  classificacao: "Embalagem danificada",
  descricao: "Caixa amassada na descarga",
  lacres: [],
  papel: "",
  pedido: "",
  vendedor: "",
  nfDevolucao: "",
  boleto: "nao_aplicavel",
  recebidoPor: "",
  itens: [
    {
      codigo: "1",
      nome: "Pimenta 20g",
      unidade: "UN",
      quantidade: 30,
      total: true,
      valorUnit: 2.6,
    },
    {
      codigo: "2",
      nome: "Canela 10g",
      unidade: "UN",
      quantidade: 5,
      total: false,
      valorUnit: null,
    },
  ],
  anexos: [],
};

describe("Avarias", () => {
  beforeEach(() => resetAll());

  it("valida campos obrigatórios", () => {
    const p = validarOcorrencia({ ...base, nf: "", itens: [], origem: "" });
    expect(p.join("|")).toMatch(/nota fiscal/);
    expect(p.join("|")).toMatch(/produto/);
    expect(p.join("|")).toMatch(/origem/);
  });

  it("papel de avaria substitui a NF e não se repete", () => {
    const semNf = { ...base, nf: "", papel: "261126089002", pedido: "9572", vendedor: "WEBERTON" };
    expect(validarOcorrencia(semNf).join("|")).not.toMatch(/nota fiscal/);
    const o = registrarOcorrencia(semNf);
    expect(acharPapel(" 2611 26089002 ")?.numero).toBe(o.numero);
    expect(validarOcorrencia(semNf).join("|")).toMatch(/já está na avaria/);
    expect(validarOcorrencia({ ...base, nf: "", papel: "" }).join("|")).toMatch(/papel/);
  });

  it("numera por ano e calcula o valor estimado", () => {
    const a = registrarOcorrencia(base);
    const b = registrarOcorrencia(base);
    expect([a.numero, b.numero]).toEqual(["AV-2026-0001", "AV-2026-0002"]);
    expect(valorEstimado(a)).toBe(78);
    expect(proximoNumero("devolucao", getState().ocorrencias, new Date("2026-12-08"))).toBe(
      "DV-2026-0001",
    );
  });

  it("valor unitário inválido (NaN) não contamina o total estimado", () => {
    const item = {
      codigo: "1",
      nome: "Pimenta 20g",
      unidade: "UN",
      quantidade: 3,
      total: true,
      valorUnit: Number("R$ 12,50".replace(",", ".")),
    };
    expect(valorItem(item)).toBeNull();
    expect(valorEstimado({ itens: [item] })).toBe(0);
  });

  it("linha do tempo, cancelamento com motivo e situação final travada", () => {
    const o = registrarOcorrencia(base);
    anotar(o.id, "Cliente enviou fotos");
    expect(() => mudarStatus(o.id, "cancelada")).toThrow(/motivo/);
    mudarStatus(o.id, "em_analise");
    mudarStatus(o.id, "concluida", "Baixa autorizada");
    expect(() => mudarStatus(o.id, "em_analise")).toThrow();
    const h = getState().ocorrencias[0]!.historico.map((x) => x.acao);
    expect(h).toHaveLength(4);
    expect(h[3]).toMatch(/Em análise → Concluída/);
  });

  it("aparece no sino e no Registro do Mês", () => {
    const o = registrarOcorrencia(base);
    expect(listarAvisos(getState()).map((a) => a.id)).toContain("avarias-novas");
    const mes = o.criadoEm.slice(0, 7);
    expect(atividadesDoMes(getState(), mes).some((a) => a.tipo === "Avaria")).toBe(true);
  });
});

describe("Lacres e relatório de avarias", () => {
  beforeEach(() => resetAll());

  it("lacre nasce pendente, não repete e é conferido", () => {
    const o = registrarOcorrencia({ ...base, lacres: [novoLacre(" 000123 ")], papel: "PA-55" });
    expect(o.lacres[0]).toMatchObject({ numero: "000123", situacao: "pendente" });
    expect(acharLacre("000123")?.numero).toBe(o.numero);
    expect(validarOcorrencia({ ...base, lacres: [novoLacre("000123")] }).join()).toMatch(/já está/);
    expect(() => incluirLacre(o.id, "000123")).toThrow();
    incluirLacre(o.id, "000124");
    expect(() => conferirLacre(o.id, "000124", "violado")).toThrow(/Descreva/);
    conferirLacre(o.id, "000123", "conferido");
    conferirLacre(o.id, "000124", "violado", "Saco rasgado");
    const l = getState().ocorrencias[0]!.lacres.map((x) => x.situacao);
    expect(l).toEqual(["conferido", "violado"]);
    expect(listarAvisos(getState()).map((a) => a.id)).not.toContain("lacres-pendentes");
  });

  it("relatório do período: resumo, totais e PDF", () => {
    registrarOcorrencia({ ...base, lacres: [novoLacre("1")] });
    const b = registrarOcorrencia({ ...base, motorista: "Maria", lacres: [novoLacre("2")] });
    mudarStatus(b.id, "cancelada", "lançado errado");
    registrarOcorrencia({ ...base, data: "2026-11-02T10:00:00.000Z" });
    const lista = avariasDoPeriodo(getState(), "2026-12-01", "2026-12-31");
    expect(lista).toHaveLength(2);
    const r = resumoAvarias(lista);
    expect([r.avarias, r.canceladas, r.pendentes, r.valor]).toEqual([1, 1, 1, 78]);
    expect(r.porMotorista[0]![0]).toBe("João");
    expect(
      montarRelatorioAvarias(getState(), "2026-12-01", "2026-12-31").getNumberOfPages(),
    ).toBeGreaterThan(0);
  });
});

describe("Devoluções e triagem", () => {
  beforeEach(() => resetAll());
  const dev: DadosOcorrencia = {
    ...base,
    tipo: "devolucao",
    origem: "",
    classificacao: "Cliente recusou",
    descricao: "",
    recebidoPor: "Paulo",
    boleto: "com_boleto",
    nfDevolucao: "998",
    itens: [
      {
        codigo: "1",
        nome: "Pimenta 20g",
        unidade: "UN",
        quantidade: 30,
        total: true,
        valorUnit: null,
      },
    ],
  };

  it("exige triagem completa de cada item", () => {
    expect(validarOcorrencia(dev).join("|")).toMatch(/conferida/);
  });

  it("nunca volta direto ao disponível; divergência e boleto na linha do tempo", async () => {
    const { mudarBoleto, statusDaTriagem } = await import("@/lib/ocorrencias");
    const o = registrarOcorrencia({
      ...dev,
      itens: [
        {
          ...dev.itens[0]!,
          qtdConferida: 28,
          embalagem: "integra",
          condicao: "boa",
          destino: "aguardando_comercial",
        },
      ],
    });
    expect(o.numero).toBe("DV-2026-0001");
    expect(o.status).toBe("aguardando_comercial");
    expect(o.historico[0]!.acao).toMatch(/DIVERGÊNCIA/);
    expect(statusDaTriagem([{ ...dev.itens[0]!, destino: "bloqueada" }])).toBe(
      "aguardando_destinacao",
    );
    mudarBoleto(o.id, "regularizado", "pago");
    expect(getState().ocorrencias[0]!.boleto).toBe("regularizado");
    expect(listarAvisos(getState()).map((a) => a.id)).toContain("devolucoes-decisao");
  });
});
