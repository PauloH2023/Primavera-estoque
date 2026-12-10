/**
 * Números do Painel Executivo — sempre calculados dos dados reais do app
 * (importações do Cronos, inventários, ajustes, ocorrências). Nada inventado:
 * quando não há dado suficiente, a função devolve vazio e a tela explica.
 */
import type { Analysis, Snapshot, State } from "./store";
import { elegivel } from "./elegivel";

const diaMes = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * REGRA DOS GRÁFICOS: só produtos vendidos em UNIDADE (UN/UND).
 * A logística não trabalha com produção, insumos, compras, KG etc.
 */
export const ehUN = (unidade: string | null | undefined) =>
  /^(UN|UND|UNID|UNIDADE|UNI)$/i.test(String(unidade ?? "").trim());

/** Snapshots em ordem de data, só com produtos de venda em UN. */
function ordenados(snapshots: Snapshot[], produtos: State["produtos"]) {
  return [...snapshots]
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((s) => ({
      ...s,
      itens: s.itens.filter((i) => {
        const p = produtos[i.codigo];
        return !!p && elegivel(p) && ehUN(p.unidade);
      }),
    }));
}

/** Evolução do estoque: total em unidades e produtos zerados em cada atualização. */
export function evolucaoEstoque(s: Pick<State, "snapshots" | "produtos">, max = 12) {
  return ordenados(s.snapshots, s.produtos)
    .slice(-max)
    .map((sn) => ({
      data: diaMes(sn.data),
      unidades: Math.round(sn.itens.reduce((t, i) => t + Math.max(i.saldo, 0), 0)),
      zerados: sn.itens.filter((i) => i.saldo === 0).length,
    }));
}

/**
 * Entradas × saídas entre uma atualização e a seguinte (variação do saldo,
 * produto a produto): o que subiu conta como entrada, o que desceu como saída.
 */
export function entradasSaidas(s: Pick<State, "snapshots" | "produtos">, max = 10) {
  const sn = ordenados(s.snapshots, s.produtos);
  const out: { data: string; entradas: number; saidas: number }[] = [];
  for (let k = 1; k < sn.length; k++) {
    const antes = new Map(sn[k - 1]!.itens.map((i) => [i.codigo, i.saldo]));
    let entradas = 0;
    let saidas = 0;
    for (const i of sn[k]!.itens) {
      const d = i.saldo - (antes.get(i.codigo) ?? 0);
      if (d > 0) entradas += d;
      else saidas += -d;
    }
    out.push({
      data: diaMes(sn[k]!.data),
      entradas: Math.round(entradas),
      saidas: Math.round(saidas),
    });
  }
  return out.slice(-max);
}

/** Produtos fora do normal, por categoria (as que mais precisam de atenção). */
export function criticosPorCategoria(a: Analysis[], max = 8) {
  const m = new Map<string, number>();
  for (const x of a)
    if (x.level === "critico" || x.level === "atencao")
      m.set(x.categoria || "Sem categoria", (m.get(x.categoria || "Sem categoria") ?? 0) + 1);
  return [...m.entries()]
    .sort((x, y) => y[1] - x[1])
    .slice(0, max)
    .map(([categoria, produtos]) => ({ categoria, produtos }));
}

/**
 * Acuracidade: % dos itens contados (inventários finalizados) em que a contagem
 * final bateu com o sistema. null = ainda não há inventário finalizado.
 */
export function acuracidade(s: Pick<State, "inventarios">) {
  const itens = s.inventarios
    .filter((i) => i.etapa === "finalizado")
    .flatMap((i) => i.itens)
    .filter((i) => i.final != null);
  if (!itens.length) return null;
  const certos = itens.filter((i) => Math.abs(i.final! - i.sistema) < 1e-9).length;
  return { percentual: (certos / itens.length) * 100, contados: itens.length, certos };
}

/**
 * Divergências em aberto: ajustes ainda não lançados no Cronos (diferença
 * físico × sistema), produtos marcados com divergência e devoluções com
 * quantidade conferida diferente da NF.
 */
export function divergencias(s: State, a: Analysis[]) {
  const ajustes = s.ajustes.filter(
    (x) => (x.status === "pendente" || x.status === "aprovado") && x.diferenca !== 0,
  ).length;
  const produtos = a.filter((x) => x.divergencia).length;
  const devolucoes = s.ocorrencias.filter(
    (o) =>
      o.tipo === "devolucao" &&
      o.status !== "concluida" &&
      o.status !== "cancelada" &&
      o.itens.some((i) => i.qtdConferida != null && i.qtdConferida !== i.quantidade),
  ).length;
  return { total: ajustes + produtos + devolucoes, ajustes, produtos, devolucoes };
}

/** Situação do estoque (só UN): quantos estão negativos, zerados e abaixo do mínimo. */
export function situacaoUN(a: Analysis[]): {
  chave: "negativos" | "zerados" | "minimo";
  nome: string;
  produtos: number;
}[] {
  const un = a.filter((x) => ehUN(x.unidade));
  return [
    { chave: "negativos", nome: "Negativos", produtos: un.filter((x) => x.negativo).length },
    { chave: "zerados", nome: "Zerados", produtos: un.filter((x) => x.zerado).length },
    {
      chave: "minimo",
      nome: "Abaixo do mínimo",
      produtos: un.filter((x) => x.abaixoMinimo && x.saldo > 0).length,
    },
  ];
}

export type Gravidade = "critico" | "atencao";

/**
 * Produtos críticos e com risco de ruptura (só UN): ainda TÊM estoque, mas a
 * cobertura (dias que o estoque aguenta com a venda média) está até o limite de
 * "atenção". Os que já estão em falta (saldo ≤ 0) vêm só como contagem, para o
 * gráfico mostrar quem ainda dá tempo de salvar. Do mais urgente ao menos.
 */
export function rupturaUN(a: Analysis[], limites: { critico: number; atencao: number }, max = 10) {
  return a
    .filter((x) => ehUN(x.unidade))
    .map((x) => {
      const falta = x.saldo <= 0;
      // dias inteiros (para baixo) — a cor bate com o número mostrado na barra
      const dias = falta ? 0 : x.cobertura == null ? null : Math.floor(x.cobertura);
      const gravidade: Gravidade | null = falta
        ? null
        : dias != null && dias <= limites.critico
          ? "critico"
          : dias != null && dias <= limites.atencao
            ? "atencao"
            : null;
      return { x, dias, gravidade };
    })
    .filter((r): r is { x: Analysis; dias: number; gravidade: Gravidade } => r.gravidade != null)
    .sort((p, q) => p.dias - q.dias || q.x.score - p.x.score)
    .slice(0, max)
    .map(({ x, dias, gravidade }) => ({
      produto: x.nome.length > 34 ? `${x.nome.slice(0, 33)}…` : x.nome,
      codigo: x.codigo,
      dias: Math.floor(dias), // dias inteiros, para baixo (nunca promete dia a mais)
      // barra mínima para quem já está em falta continuar visível
      barra: Math.max(dias, 0.3),
      gravidade,
    }));
}
