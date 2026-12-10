/** Testes do relatório de avarias (totais no rodapé). Rode com: npm test */
import { describe, expect, it } from "vitest";
import { registrarOcorrencia, type DadosOcorrencia } from "@/lib/ocorrencias";
import { montarRelatorioAvarias, resumoAvarias } from "@/lib/relatorioAvarias";
import { getState, resetAll } from "@/lib/store";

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
    { codigo: "1", nome: "Pimenta 20g", unidade: "UN", quantidade: 10, total: true, valorUnit: 2 },
  ],
  anexos: [],
};

describe("Relatório de avarias", () => {
  it("soma os totais por origem, por motorista e o valor do período", () => {
    resetAll();
    registrarOcorrencia(base); // Transporte · João · 10 × R$ 2,00 = R$ 20,00
    registrarOcorrencia({
      ...base,
      origem: "Armazenagem",
      motorista: "Maria",
      itens: [
        { codigo: "2", nome: "Sal", unidade: "UN", quantidade: 5, total: true, valorUnit: 4 },
      ],
    }); // Armazenagem · Maria · 5 × R$ 4,00 = R$ 20,00
    const r = resumoAvarias(getState().ocorrencias);
    expect(r.valor).toBe(40);
    // A ordem das linhas empata quando os valores são iguais — compara sem ordem.
    expect(Object.fromEntries(r.porOrigem)).toEqual({
      Transporte: { qtd: 1, valor: 20 },
      Armazenagem: { qtd: 1, valor: 20 },
    });
    expect(Object.fromEntries(r.porMotorista)).toEqual({
      João: { qtd: 1, valor: 20 },
      Maria: { qtd: 1, valor: 20 },
    });
  });

  it("o PDF traz o total no rodapé das tabelas", () => {
    resetAll();
    registrarOcorrencia(base);
    registrarOcorrencia({
      ...base,
      origem: "Armazenagem",
      motorista: "Maria",
      itens: [
        { codigo: "2", nome: "Sal", unidade: "UN", quantidade: 5, total: true, valorUnit: 4 },
      ],
    });
    const out = montarRelatorioAvarias(getState(), "2026-12-01", "2026-12-31").output();
    // "Total" 3×: rodapé de "Por origem", de "Por motorista" e da tabela de
    // detalhe (o cabeçalho do relatório já diz que as canceladas ficam fora).
    expect(out.match(/Total/g)?.length).toBe(3);
    expect(out).toContain("40,00");
  });
});
