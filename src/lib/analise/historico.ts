/**
 * ============================================================================
 * Histórico das análises e comparação com o dia anterior
 * ----------------------------------------------------------------------------
 * Cada análise é guardada automaticamente (uma por data de referência; se
 * reenviar os relatórios do mesmo dia, ela é substituída). Fica só o resumo
 * de cada produto, então ocupa pouco espaço (até 90 dias guardados).
 *
 * A comparação mostra o que ENTROU ou SAIU desde a análise anterior:
 * ação imediata, negativos, zerados, abaixo do mínimo e risco alto.
 * ============================================================================
 */
import { fmt } from "@/lib/store";
import type { Analise, Secao, Tom } from "./motor";

export type ResumoProduto = {
  nome: string;
  saldo: number | null;
  matriz: Tom;
  negativo: boolean;
  zerado: boolean;
  abaixoMin: boolean;
  riscoAlto: boolean;
};
export type Totais = {
  produtos: number;
  acao: number;
  acompanhar: number;
  monitorar: number;
  normal: number;
  negativos: number;
  zerados: number;
  abaixoMin: number;
  riscoAlto: number;
};
export type ResumoDia = {
  data: string;
  salvoEm: string;
  filial: string;
  totais: Totais;
  produtos: Record<string, ResumoProduto>;
};

/** "26/11/2026" → número para ordenar */
export const ordemData = (d: string) => {
  const [dd, mm, aa] = d.slice(0, 10).split("/").map(Number);
  return (aa ?? 0) * 10000 + (mm ?? 0) * 100 + (dd ?? 0);
};

export function resumir(a: Analise): ResumoDia {
  const produtos: Record<string, ResumoProduto> = {};
  for (const p of a.produtos)
    produtos[p.codigo] = {
      nome: p.nome,
      saldo: p.saldo,
      matriz: p.matriz,
      negativo: p.negativo,
      zerado: p.zerado,
      abaixoMin: p.abaixoMin,
      riscoAlto: p.risco === "critico",
    };
  const conta = (f: (p: ResumoProduto) => boolean) => Object.values(produtos).filter(f).length;
  return {
    data: a.cab.data,
    salvoEm: new Date().toISOString(),
    filial: a.cab.filial,
    produtos,
    totais: {
      produtos: a.produtos.length,
      acao: conta((p) => p.matriz === "critico"),
      acompanhar: conta((p) => p.matriz === "atencao"),
      monitorar: conta((p) => p.matriz === "monitorar"),
      normal: conta((p) => p.matriz === "normal"),
      negativos: conta((p) => p.negativo),
      zerados: conta((p) => p.zerado),
      abaixoMin: conta((p) => p.abaixoMin),
      riscoAlto: conta((p) => p.riscoAlto),
    },
  };
}

/** Insere/substitui o dia no histórico, mantendo os 90 mais recentes. */
export function guardar(hist: ResumoDia[], r: ResumoDia) {
  return [...hist.filter((h) => h.data !== r.data), r]
    .sort((a, b) => ordemData(a.data) - ordemData(b.data))
    .slice(-90);
}

/** Análise imediatamente anterior à data informada. */
export const anteriorA = (hist: ResumoDia[], data: string) =>
  [...hist]
    .filter((h) => ordemData(h.data) < ordemData(data))
    .sort((a, b) => ordemData(b.data) - ordemData(a.data))[0] ?? null;

type Mud = { codigo: string; nome: string; antes: string; agora: string };

/** Monta a seção "Comparação com a análise anterior" (mesmo formato das outras seções). */
export function comparar(atual: ResumoDia, ant: ResumoDia | null): Secao {
  if (!ant)
    return {
      n: 16,
      id: "comparacao",
      titulo: "Comparação com a análise anterior",
      textos: [
        "Primeira análise guardada: a comparação aparece a partir da próxima análise (de outra data).",
      ],
      tabelas: [],
      notas: [],
    };

  const cods = new Set([...Object.keys(atual.produtos), ...Object.keys(ant.produtos)]);
  const lista = (
    cond: (a: ResumoProduto | undefined, b: ResumoProduto | undefined) => boolean,
    txt: (p?: ResumoProduto) => string,
  ): Mud[] =>
    [...cods]
      .filter((c) => cond(ant.produtos[c], atual.produtos[c]))
      .map((c) => ({
        codigo: c,
        nome: (atual.produtos[c] ?? ant.produtos[c])!.nome,
        antes: txt(ant.produtos[c]),
        agora: txt(atual.produtos[c]),
      }));
  const saldo = (p?: ResumoProduto) => (p ? `saldo ${fmt(p.saldo, 0)}` : "não estava na análise");

  const blocos: [string, Mud[], Tom][] = [
    [
      "Entraram em AÇÃO IMEDIATA",
      lista((a, b) => b?.matriz === "critico" && a?.matriz !== "critico", saldo),
      "critico",
    ],
    [
      "Saíram de ação imediata",
      lista((a, b) => a?.matriz === "critico" && b?.matriz !== "critico", saldo),
      "normal",
    ],
    ["Novos negativos", lista((a, b) => !!b?.negativo && !a?.negativo, saldo), "critico"],
    [
      "Deixaram de ser negativos",
      lista((a, b) => !!a?.negativo && !!b && !b.negativo, saldo),
      "normal",
    ],
    ["Novos zerados", lista((a, b) => !!b?.zerado && !a?.zerado, saldo), "atencao"],
    ["Saíram do zero", lista((a, b) => !!a?.zerado && !!b && !b.zerado, saldo), "normal"],
    [
      "Entraram abaixo do mínimo",
      lista((a, b) => !!b?.abaixoMin && !a?.abaixoMin, saldo),
      "atencao",
    ],
    ["Voltaram ao mínimo", lista((a, b) => !!a?.abaixoMin && !!b && !b.abaixoMin, saldo), "normal"],
    [
      "Novo risco alto de ruptura",
      lista((a, b) => !!b?.riscoAlto && !a?.riscoAlto, saldo),
      "critico",
    ],
  ];

  const T = (k: keyof Totais, rot: string) => {
    const d = atual.totais[k] - ant.totais[k];
    return {
      celulas: [
        rot,
        fmt(ant.totais[k], 0),
        fmt(atual.totais[k], 0),
        d === 0 ? "=" : `${d > 0 ? "+" : ""}${d}`,
      ],
      tom: (d === 0 ? undefined : (k === "normal" ? d > 0 : d < 0) ? "normal" : "atencao") as
        Tom | undefined,
    };
  };

  return {
    n: 16,
    id: "comparacao",
    titulo: "Comparação com a análise anterior",
    textos: [
      `Análise atual: ${atual.data} · Anterior: ${ant.data}.`,
      "Mostra apenas o que mudou entre as duas análises guardadas. Mudança de classificação não indica a causa: conferir as movimentações no Cronos.",
      ...(atual.filial !== ant.filial
        ? [`Atenção: as análises são de filiais diferentes (${ant.filial} × ${atual.filial}).`]
        : []),
    ],
    tabelas: [
      {
        titulo: "Resumo",
        colunas: ["Indicador", ant.data, atual.data, "Variação"],
        linhas: [
          T("acao", "Ação imediata"),
          T("acompanhar", "Acompanhar"),
          T("monitorar", "Monitorar"),
          T("normal", "Normal"),
          T("negativos", "Negativos"),
          T("zerados", "Zerados"),
          T("abaixoMin", "Abaixo do mínimo"),
          T("riscoAlto", "Risco alto de ruptura"),
        ],
      },
      ...blocos.map(([titulo, xs, tom]) => ({
        titulo: `${titulo} (${xs.length})`,
        colunas: ["Código", "Produto", `Em ${ant.data}`, `Em ${atual.data}`],
        linhas: xs.map((m) => ({ celulas: [m.codigo, m.nome, m.antes, m.agora], tom })),
        vazio: "Nenhuma mudança.",
      })),
    ],
    notas: [],
  };
}
