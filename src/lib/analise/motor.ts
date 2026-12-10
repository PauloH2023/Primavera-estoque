/**
 * ============================================================================
 * Motor da Análise Diária — "RESPOSTAS TAREFAS — CONTROLE DIÁRIO DE ESTOQUE"
 * ----------------------------------------------------------------------------
 * Segue o PROMPT OFICIAL: cruza Inventário + Curva ABC + Movimentação +
 * Tabela de Referência (seção 12) + contagens físicas + NF-e/MDF-e e monta
 * as 15 seções do formato obrigatório.
 *
 * Regras principais aplicadas aqui:
 *   • Produtos em KG são EXCLUÍDOS de tudo (regra absoluta).
 *   • Nada é inventado: sem dado, a célula mostra "—" e a limitação é explicada.
 *   • Divergência = Estoque físico contado − Saldo sistêmico.
 *   • Diferença p/ mínimo = Estoque atual − Estoque mínimo.
 *   • Consumo médio/dia = Qtd vendida (ou saída) no período ÷ dias do período.
 *   • Cobertura (dias) = Estoque atual ÷ Consumo médio/dia.
 *   • Cada relatório usa o PRÓPRIO período (30 dias ou não), sem bloquear.
 *
 * Cada seção vira um objeto "Secao" (textos + tabelas), que é usado tanto
 * para mostrar na tela quanto para gerar o PDF. Assim tela e PDF são iguais.
 * ============================================================================
 */
import { fmt } from "@/lib/store";
import { ehDescontinuado, ehGrupoDescontinuado, ehGrupoMaterial, ehKg } from "@/lib/elegivel";
import {
  nfDaChave,
  tipoMovLabel,
  type Documento,
  type Mov,
  type MovItem,
  type Periodo,
} from "./leitura";
import { AVISO_CABECALHO, PONTOS_ATENCAO, REFERENCIA_FONTE, type RefItem } from "./referencia";

/* ------------------------------ Tipos ------------------------------ */

export type Tom = "critico" | "atencao" | "monitorar" | "normal" | "indefinido";
export const tomEmoji: Record<Tom, string> = {
  critico: "🔴",
  atencao: "🟠",
  monitorar: "🟡",
  normal: "🟢",
  indefinido: "⚪",
};
export const tomTexto: Record<Tom, string> = {
  critico: "CRÍTICO",
  atencao: "ATENÇÃO",
  monitorar: "MONITORAR",
  normal: "NORMAL",
  indefinido: "NÃO DETERMINÁVEL",
};

export type Linha = { celulas: string[]; tom?: Tom | undefined };
export type Tabela = {
  titulo?: string | undefined;
  colunas: string[];
  linhas: Linha[];
  vazio?: string | undefined;
};
export type Secao = {
  n: number;
  id: string;
  titulo: string;
  textos: string[];
  tabelas: Tabela[];
  notas: string[];
};

export type Config = {
  cobertura: { critico: number; atencao: number; monitorar: number };
  horizonte: number;
  topAlta: number;
  /** Grupos do Inventário que ficam fora (materiais, embalagens…). null = padrão: grupos 98.xx e 99.xx */
  gruposExcluidos: string[] | null;
};
/** Padrão: grupos cujo código começa com 98 ou 99 (imobilizados, matéria-prima, embalagens). */
export const grupoExcluidoPadrao = (g: string) => ehGrupoMaterial(g);
export const configPadrao: Config = {
  cobertura: { critico: 6, atencao: 15, monitorar: 30 },
  horizonte: 30,
  topAlta: 20,
  gruposExcluidos: null,
};

export type Produto = {
  codigo: string;
  nome: string;
  unidade: string;
  grupo: string;
  saldo: number | null; // saldo sistêmico usado
  fonteSaldo: string;
  saldoInv: number | null;
  saldoAbc: number | null;
  saldoMov: number | null;
  difRelatorios: string[];
  vendida: number | null;
  ordemAbc: number | null;
  classeDia: "A" | "B" | "C" | null;
  classeRef: "A" | "B" | "C" | null;
  classe: "A" | "B" | "C" | null;
  fonteClasse: string;
  minimo: number | null;
  fonteMinimo: string;
  nomeRef: string | null;
  mov: MovItem | null;
  consumoDia: number | null;
  qtdConsumida: number | null;
  fonteConsumo: string;
  periodoConsumo: string;
  cobertura: number | null;
  fisico: number | null;
  divergencia: number | null;
  divPct: number | null;
  negativo: boolean;
  zerado: boolean;
  abaixoMin: boolean;
  demanda: boolean;
  semMov: boolean | null; // null = não dá para saber (sem ABC e sem Movimentação)
  evidenciaMov: string[];
  negativoEm: Mov | null;
  risco: Tom | null; // risco de ruptura (Tarefa 7); null = sem risco aparente
  riscoMotivo: string;
  matriz: Tom;
  motivos: string[];
  acao: string;
};

export type Analise = {
  cab: { data: string; filial: string; periodo: string; relatorios: string[] };
  /** Grupos do Inventário, com quantos produtos e se ficaram fora da análise. */
  grupos: { nome: string; qtd: number; excluido: boolean }[];
  produtos: Produto[];
  secoes: Secao[];
  whatsapp: string;
  avisos: string[];
};

/* ------------------------------ Ajudantes ------------------------------ */

const f0 = (n: number | null | undefined) => fmt(n ?? null, 0);
const f1 = (n: number | null | undefined) => fmt(n ?? null, 1);
const f2 = (n: number | null | undefined) => fmt(n ?? null, 2);
const sinal = (n: number | null) => (n == null ? "—" : `${n > 0 ? "+" : ""}${fmt(n, 2)}`);
const normNome = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
const NENHUM = "Nenhum produto identificado nos dados disponíveis.";
const CAUSA_NI =
  "⚠️ Causa não identificada nos relatórios. Necessária conferência física e rastreamento das movimentações.";
const COB_NC = "⚠️ Cobertura não calculada: dados insuficientes nos relatórios enviados.";

/** Escolhe o documento mais recente de cada tipo (pela ordem de carga). */
function ultimo<T extends Documento["tipo"]>(docs: Documento[], tipo: T) {
  return [...docs].reverse().find((d) => d.tipo === tipo) as
    Extract<Documento, { tipo: T }> | undefined;
}

/* ------------------------------ Motor ------------------------------ */

export function analisar(
  docs: Documento[],
  contagens: Record<string, number>,
  referencia: RefItem[],
  cfg: Config = configPadrao,
  dataContagem: string | null = null,
): Analise {
  const inv = ultimo(docs, "inventario");
  const abc = ultimo(docs, "abc");
  const mov = ultimo(docs, "movimentacao");
  const nfes = docs.filter((d) => d.tipo === "nfe") as Extract<Documento, { tipo: "nfe" }>[];
  const mdfes = docs.filter((d) => d.tipo === "mdfe") as Extract<Documento, { tipo: "mdfe" }>[];
  const avisos: string[] = [];
  const pend: string[] = []; // pendências e observações (seção 14)

  // Duplicados do mesmo tipo: usa o último enviado e avisa
  for (const t of ["inventario", "abc", "movimentacao"] as const) {
    const n = docs.filter((d) => d.tipo === t).length;
    if (n > 1)
      avisos.push(
        `${n} documentos do tipo "${t}" enviados: foi usado o último carregado (${ultimo(docs, t)!.arquivo}).`,
      );
  }

  /* ---- Filial: usa a do Inventário (ou a primeira encontrada) e ignora as outras ---- */
  const filialBase = inv?.filial ?? abc?.filial ?? mov?.filial ?? "";
  const daFilial = <T extends { filial: string }>(xs: T[] | undefined, doc: string) => {
    if (!xs) return undefined;
    const outras = [...new Set(xs.map((x) => x.filial).filter((f) => f && f !== filialBase))];
    if (outras.length)
      avisos.push(
        `${doc}: itens da(s) filial(is) ${outras.join(", ")} foram ignorados; a análise usa somente ${filialBase}.`,
      );
    return xs.filter((x) => !x.filial || !filialBase || x.filial === filialBase);
  };
  const invItens = daFilial(inv?.itens, "Inventário");
  const abcItens = daFilial(abc?.itens, "Curva ABC");
  const movItens = daFilial(mov?.itens, "Movimentação");

  /* ---- Regra absoluta: KG fora ---- */
  const kg = new Set<string>();
  invItens?.forEach((i) => ehKg(i.unidade) && kg.add(i.codigo));
  abcItens?.forEach((i) => ehKg(i.unidade) && kg.add(i.codigo));
  movItens?.forEach((i) => ehKg(i.unidade) && kg.add(i.codigo));
  /* ---- Produtos descontinuados: fora de toda a análise (lista em Configurações) ---- */
  const descont = new Set<string>();
  for (const xs of [invItens, abcItens, movItens])
    xs?.forEach((i) => ehDescontinuado(i.codigo) && descont.add(i.codigo));
  descont.forEach((c) => kg.add(c));

  /* ---- Grupos fora da análise (materiais, embalagens, imobilizados…) ---- */
  const excluiGrupo = (g: string) =>
    ehGrupoDescontinuado(g) ||
    (cfg.gruposExcluidos ? cfg.gruposExcluidos.includes(g) : grupoExcluidoPadrao(g));
  const gruposMap = new Map<string, number>();
  invItens
    ?.filter((i) => !kg.has(i.codigo))
    .forEach((i) => gruposMap.set(i.grupo, (gruposMap.get(i.grupo) ?? 0) + 1));
  const gruposInv = [...gruposMap.entries()]
    .map(([nome, qtd]) => ({ nome, qtd, excluido: excluiGrupo(nome) }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const foraGrupo = new Set(invItens?.filter((i) => excluiGrupo(i.grupo)).map((i) => i.codigo));

  const invMap = new Map(
    invItens
      ?.filter((i) => !kg.has(i.codigo) && !foraGrupo.has(i.codigo))
      .map((i) => [i.codigo, i]),
  );
  const abcMap = new Map(
    abcItens
      ?.filter((i) => !kg.has(i.codigo) && !foraGrupo.has(i.codigo))
      .map((i) => [i.codigo, i]),
  );
  const movMap = new Map(
    movItens
      ?.filter((i) => !kg.has(i.codigo) && !foraGrupo.has(i.codigo))
      .map((i) => [i.codigo, i]),
  );
  const refMap = new Map(referencia.map((r) => [r.codigo, r]));

  // Classe ABC do dia: participação acumulada no valor vendido (critério 80% / 15% / 5%)
  const classeDia = new Map<string, "A" | "B" | "C">();
  if (abc) {
    let acc = 0;
    // percentuais da própria filial (o relatório recomeça a % em cada filial)
    for (const i of [...(abcItens ?? [])].sort((a, b) => a.ordem - b.ordem)) {
      acc += Math.max(i.pct, 0);
      classeDia.set(i.codigo, i.pct <= 0 ? "C" : acc <= 80 ? "A" : acc <= 95 ? "B" : "C");
    }
  }

  // Universo: produtos do Inventário (sem KG). Sem inventário: união dos demais.
  const codigos = inv ? [...invMap.keys()] : [...new Set([...abcMap.keys(), ...movMap.keys()])];
  if (!inv)
    avisos.push(
      "Inventário de Estoque não enviado: o saldo sistêmico foi obtido da Movimentação (saldo final) ou da Curva ABC (saldo atual), e isso é indicado em cada produto.",
    );
  const foraInv = inv
    ? [...new Set([...abcMap.keys(), ...movMap.keys()])].filter((c) => !invMap.has(c))
    : [];

  const per = (p: Periodo | null | undefined) =>
    p?.texto ?? "período não identificado no relatório";

  const produtos: Produto[] = codigos.map((codigo) => {
    const i = invMap.get(codigo);
    const a = abcMap.get(codigo);
    const m = movMap.get(codigo) ?? null;
    const r = refMap.get(codigo);
    const nome = i?.nome || m?.nome || a?.nome || r?.nome || "";
    const saldoInv = i?.saldo ?? null;
    const saldoAbc = a ? a.saldo : null;
    const saldoMov = m ? m.final : null;
    const saldo = saldoInv ?? saldoMov ?? saldoAbc;
    const fonteSaldo =
      saldoInv != null
        ? "Inventário"
        : saldoMov != null
          ? "Movimentação (saldo final)"
          : saldoAbc != null
            ? "Curva ABC (saldo atual)"
            : "—";

    const difRelatorios: string[] = [];
    if (saldoInv != null && saldoAbc != null && saldoAbc !== saldoInv)
      difRelatorios.push(`Inventário ${f0(saldoInv)} × Curva ABC ${f0(saldoAbc)}`);
    if (saldoInv != null && saldoMov != null && saldoMov !== saldoInv)
      difRelatorios.push(`Inventário ${f0(saldoInv)} × Movimentação ${f0(saldoMov)}`);

    // Consumo: Curva ABC (qtd vendida) e, se não houver, saídas da Movimentação
    let consumoDia: number | null = null;
    let qtdConsumida: number | null = null;
    let fonteConsumo = "—";
    let periodoConsumo = "—";
    if (a && abc?.periodo) {
      qtdConsumida = a.vendida;
      consumoDia = a.vendida / abc.periodo.dias;
      fonteConsumo = "Curva ABC (qtd vendida)";
      periodoConsumo = abc.periodo.texto;
    } else if (m && mov?.periodo) {
      qtdConsumida = m.saidas;
      consumoDia = m.saidas / mov.periodo.dias;
      fonteConsumo = "Movimentação (saídas)";
      periodoConsumo = mov.periodo.texto;
    } else if (abc?.periodo && !a) {
      qtdConsumida = 0;
      consumoDia = 0;
      fonteConsumo = "Curva ABC (sem venda registrada)";
      periodoConsumo = abc.periodo.texto;
    }
    const cobertura =
      saldo != null && consumoDia != null && consumoDia > 0
        ? Math.max(saldo, 0) / consumoDia
        : null;

    const fisico = contagens[codigo] ?? null;
    const divergencia = fisico != null && saldo != null ? +(fisico - saldo).toFixed(4) : null;
    const divPct = divergencia != null && saldo ? (divergencia / Math.abs(saldo)) * 100 : null;

    const cd = classeDia.get(codigo) ?? null;
    const classe = cd ?? r?.classe ?? null;
    const fonteClasse = cd ? "Curva ABC do dia" : r ? "Tabela de Referência" : "—";
    const minimo = r ? r.minimo : null;

    // Evidências da movimentação
    const evidenciaMov: string[] = [];
    let negativoEm: Mov | null = null;
    if (m) {
      negativoEm = m.movs.find((x) => x.saldo < 0) ?? null;
      const soma = (t: Mov["tipo"]) =>
        m.movs.filter((x) => x.tipo === t).reduce((s, x) => s + x.qtd, 0);
      const cont = (t: Mov["tipo"]) => m.movs.filter((x) => x.tipo === t).length;
      if (cont("ajuste"))
        evidenciaMov.push(
          `${cont("ajuste")} ajuste(s) de estoque no período (total ${sinal(soma("ajuste"))}): ${m.movs
            .filter((x) => x.tipo === "ajuste")
            .map((x) => `${x.data} nº ${x.numero} (${sinal(x.qtd)})`)
            .join("; ")}`,
        );
      if (cont("transf_entrada"))
        evidenciaMov.push(
          `${cont("transf_entrada")} transferência(s) de entrada (total ${sinal(soma("transf_entrada"))})`,
        );
      if (cont("transf_saida"))
        evidenciaMov.push(
          `${cont("transf_saida")} transferência(s) de saída (total ${sinal(soma("transf_saida"))})`,
        );
      if (cont("devolucao"))
        evidenciaMov.push(
          `${cont("devolucao")} devolução(ões) de venda (total ${sinal(soma("devolucao"))})`,
        );
      const pv = m.movs.filter((x) => x.tipo === "prevenda");
      if (pv.length)
        evidenciaMov.push(
          `${pv.length} pré-venda(s) pendente(s) baixando o saldo (total ${sinal(pv.reduce((s, x) => s + x.qtd, 0))})`,
        );
      const sp = m.movs.filter((x) => x.tipo === "saida" && /pendente/i.test(x.status));
      if (sp.length) evidenciaMov.push(`${sp.length} NF de saída com status pendente`);
      const fecha = m.inicial + m.movs.reduce((s, x) => s + x.qtd, 0);
      if (Math.abs(fecha - m.final) > 0.001)
        evidenciaMov.push(
          `Movimentação não fecha: saldo inicial ${f0(m.inicial)} + movimentos = ${f0(fecha)}, mas o saldo final informado é ${f0(m.final)}`,
        );
      if (negativoEm)
        evidenciaMov.push(
          `Saldo ficou negativo em ${negativoEm.data} ${negativoEm.hora} após ${negativoEm.tipoTexto} nº ${negativoEm.numero} (${sinal(negativoEm.qtd)})${negativoEm.origem ? ` — ${negativoEm.origem}` : ""}`,
        );
    }

    const negativo = saldo != null && saldo < 0;
    const zerado = saldo === 0;
    const abaixoMin = saldo != null && minimo != null && saldo < minimo;
    const demanda = (a?.vendida ?? 0) > 0 || (m?.saidas ?? 0) > 0;
    const semMov =
      !abc && !mov
        ? null
        : (a?.vendida ?? 0) === 0 &&
          (!m || (m.entradas === 0 && m.saidas === 0 && m.movs.every((x) => x.qtd === 0)));

    return {
      codigo,
      nome,
      unidade: i?.unidade || m?.unidade || a?.unidade || "UN",
      grupo: i?.grupo ?? "",
      saldo,
      fonteSaldo,
      saldoInv,
      saldoAbc,
      saldoMov,
      difRelatorios,
      vendida: a ? a.vendida : abc ? 0 : null,
      ordemAbc: a?.ordem ?? null,
      classeDia: cd,
      classeRef: r?.classe ?? null,
      classe,
      fonteClasse,
      minimo,
      fonteMinimo:
        r?.minimo != null
          ? `Tabela de Referência${r.origem && !r.origem.startsWith("Tabela padrão") ? ` (${r.origem})` : ""}`
          : "sem estoque mínimo cadastrado",
      nomeRef: r?.nome ?? null,
      mov: m,
      consumoDia,
      qtdConsumida,
      fonteConsumo,
      periodoConsumo,
      cobertura,
      fisico,
      divergencia,
      divPct,
      negativo,
      zerado,
      abaixoMin,
      demanda,
      semMov,
      evidenciaMov,
      negativoEm,
      risco: null,
      riscoMotivo: "",
      matriz: "normal",
      motivos: [],
      acao: "",
    };
  });

  /* ---- Alta movimentação: as N maiores quantidades do período ---- */
  const qtdMov = (p: Produto) => p.vendida ?? p.mov?.saidas ?? 0;
  const alta = [...produtos]
    .filter((p) => qtdMov(p) > 0)
    .sort((a, b) => qtdMov(b) - qtdMov(a))
    .slice(0, cfg.topAlta);
  const altaSet = new Set(alta.map((p) => p.codigo));
  const C = cfg.cobertura;

  /* ---- Risco de ruptura (Tarefa 7) e matriz de prioridade ---- */
  for (const p of produtos) {
    const m: string[] = [];
    if (p.negativo) m.push(`saldo negativo (${f0(p.saldo)})`);
    if (p.zerado && p.demanda) m.push("saldo zerado com demanda no período");
    else if (p.zerado) m.push("saldo zerado");
    if (p.abaixoMin) m.push(`abaixo do mínimo (${f0(p.saldo)} < ${f0(p.minimo)})`);
    if (p.cobertura != null && p.cobertura <= C.atencao)
      m.push(`cobertura de ${f1(p.cobertura)} dias`);
    if (altaSet.has(p.codigo)) m.push("alta movimentação");
    if (p.classe === "A") m.push(`classe A (${p.fonteClasse})`);
    if (p.divergencia != null && p.divergencia !== 0)
      m.push(`divergência física confirmada (${sinal(p.divergencia)})`);
    if (p.difRelatorios.length) m.push("saldo diferente entre relatórios");
    p.motivos = m;

    // Risco de ruptura
    if (p.saldo != null && p.saldo <= 0 && p.demanda) {
      p.risco = "critico";
      p.riscoMotivo = `Saldo ${f0(p.saldo)} com demanda no período (${f0(qtdMov(p))} ${p.unidade}).`;
    } else if (p.cobertura != null && p.cobertura <= C.critico) {
      p.risco = "critico";
      p.riscoMotivo = `Cobertura estimada de ${f1(p.cobertura)} dias (≤ ${C.critico}).`;
    } else if (p.abaixoMin && p.classe === "A" && p.cobertura != null && p.cobertura <= C.atencao) {
      p.risco = "critico";
      p.riscoMotivo = `Classe A abaixo do mínimo com cobertura de ${f1(p.cobertura)} dias.`;
    } else if (p.cobertura != null && p.cobertura <= C.atencao) {
      p.risco = "atencao";
      p.riscoMotivo = `Cobertura estimada de ${f1(p.cobertura)} dias (≤ ${C.atencao}).`;
    } else if (p.abaixoMin && p.demanda) {
      p.risco = "atencao";
      p.riscoMotivo = `Abaixo do mínimo (${f0(p.saldo)} < ${f0(p.minimo)}) com demanda no período.`;
    } else if (p.cobertura != null && p.cobertura <= C.monitorar) {
      p.risco = "monitorar";
      p.riscoMotivo = `Cobertura estimada de ${f1(p.cobertura)} dias (≤ ${C.monitorar}).`;
    } else if (p.abaixoMin) {
      p.risco = "monitorar";
      p.riscoMotivo = "Abaixo do mínimo, sem demanda registrada no período.";
    } else if (p.consumoDia == null && p.saldo != null && p.saldo > 0) {
      p.risco = "indefinido";
      p.riscoMotivo = "Sem dados de venda/saída para estimar o consumo.";
    }

    // Matriz de prioridade
    const fisicoDiv = p.divergencia != null && p.divergencia !== 0;
    if (p.negativo || (p.zerado && p.demanda) || p.risco === "critico" || fisicoDiv)
      p.matriz = "critico";
    else if (
      p.risco === "atencao" ||
      p.abaixoMin ||
      p.difRelatorios.length ||
      (p.zerado && p.semMov === false)
    )
      p.matriz = "atencao";
    else if (p.risco === "monitorar" || p.zerado || (p.semMov && (p.saldo ?? 0) > 0))
      p.matriz = "monitorar";
    else if (p.risco === "indefinido" || p.saldo == null) p.matriz = "indefinido";
    else p.matriz = "normal";

    p.acao = p.negativo
      ? "Conferir fisicamente, rastrear as saídas no Cronos e validar lançamentos antes de qualquer ajuste."
      : p.zerado && p.demanda
        ? "Conferir no local se o produto está realmente zerado e acompanhar a reposição."
        : fisicoDiv
          ? "Recontar, rastrear as movimentações e submeter o ajuste à autorização do responsável."
          : p.risco === "critico"
            ? "Conferir o saldo físico e acompanhar a reposição com prioridade."
            : p.abaixoMin
              ? "Acompanhar a reposição até voltar ao mínimo cadastrado."
              : p.difRelatorios.length
                ? "Validar no Cronos qual saldo está correto (relatórios divergem)."
                : p.risco === "atencao" || p.risco === "monitorar"
                  ? "Acompanhar o consumo e a evolução do saldo."
                  : p.semMov && (p.saldo ?? 0) > 0
                    ? "Investigar o estoque sem movimentação no período antes de qualquer conclusão."
                    : "Nenhuma ação imediata.";
  }

  /* ---- NF-e e MDF-e × Movimentação ---- */
  const numerosMov = new Set<number>();
  movItens?.forEach((i) =>
    i.movs.forEach((x) => {
      const n = Number(x.numero);
      if (n) numerosMov.add(n);
    }),
  );
  const nfLinhas: Linha[] = [];
  for (const nf of nfes) {
    const itens = nf.itens.filter((it) => !ehKg(it.unidade) && !kg.has(it.codigo));
    const achou = mov ? numerosMov.has(Number(nf.numero)) : null;
    nfLinhas.push({
      celulas: [
        `${nf.numero}${nf.serie ? `/${nf.serie}` : ""}`,
        nf.emissao ?? "—",
        nf.operacao === "entrada" ? "Entrada" : "Saída",
        nf.operacao === "entrada" ? nf.emitente : nf.destinatario,
        itens.map((it) => `${it.codigo} (${f0(it.qtd)} ${it.unidade})`).join(", ") || "—",
        achou == null
          ? "Movimentação não enviada"
          : achou
            ? "Encontrada na movimentação"
            : "NÃO encontrada na movimentação",
      ],
      tom: achou === false ? "atencao" : undefined,
    });
    if (achou === false)
      pend.push(
        `NF-e ${nf.numero} (${nf.operacao}) não aparece na Movimentação por Produto: verificar se foi lançada no Cronos (ou se está fora do período do relatório).`,
      );
  }
  for (const md of mdfes) {
    const faltam = md.nfes.map(nfDaChave).filter((n) => mov && !numerosMov.has(Number(n)));
    nfLinhas.push({
      celulas: [
        `MDF-e ${md.numero}`,
        md.emissao ?? "—",
        `${md.ufIni}→${md.ufFim}`,
        `${md.nfes.length} NF-e`,
        md.nfes.map(nfDaChave).join(", "),
        !mov
          ? "Movimentação não enviada"
          : faltam.length
            ? `${faltam.length} NF não encontrada(s): ${faltam.join(", ")}`
            : "Todas encontradas",
      ],
      tom: faltam.length ? "atencao" : undefined,
    });
    if (faltam.length)
      pend.push(
        `MDF-e ${md.numero}: NF ${faltam.join(", ")} não aparecem na Movimentação por Produto.`,
      );
  }

  /* ---- Cabeçalho ---- */
  const dataRef =
    inv?.posicao ??
    inv?.emissao?.slice(0, 10) ??
    abc?.periodo?.fim ??
    mov?.periodo?.fim ??
    new Date().toLocaleDateString("pt-BR");
  const filial = filialBase || "não identificada nos relatórios";
  const periodos: string[] = [];
  if (abc) periodos.push(`Curva ABC: ${per(abc.periodo)}`);
  if (mov) periodos.push(`Movimentação: ${per(mov.periodo)}`);
  const relatorios = [
    inv &&
      `Inventário de Estoque (${inv.arquivo}; emissão ${inv.emissao ?? "—"}; posição até ${inv.posicao ?? "—"})`,
    mov &&
      `Movimentação por Produto (${mov.arquivo}; emissão ${mov.emissao ?? "—"}; ${per(mov.periodo)})`,
    abc &&
      `Curva ABC de Vendas (${abc.arquivo}; emissão ${abc.emissao ?? "—"}; ${per(abc.periodo)})`,
    nfes.length ? `${nfes.length} NF-e (XML)` : null,
    mdfes.length ? `${mdfes.length} MDF-e (XML)` : null,
    Object.keys(contagens).length
      ? `Contagem física: ${Object.keys(contagens).length} produto(s)${dataContagem ? ` em ${dataContagem}` : ""}`
      : null,
    REFERENCIA_FONTE,
  ].filter(Boolean) as string[];

  /* ---- Verificações dos documentos (limitações) ---- */
  if (!inv) pend.push("Inventário de Estoque não enviado.");
  if (!abc)
    pend.push(
      "Curva ABC de Vendas não enviada: classe do dia e vendas indisponíveis (usada a classe da Tabela de Referência quando houver).",
    );
  if (!mov)
    pend.push(
      "Movimentação por Produto não enviada: sem evidências de entradas, saídas, ajustes e transferências.",
    );
  if (abc?.periodo && mov?.periodo && abc.periodo.texto !== mov.periodo.texto)
    pend.push(
      `Períodos diferentes entre Curva ABC (${abc.periodo.texto}) e Movimentação (${mov.periodo.texto}). Os cálculos não foram bloqueados: cada relatório usa o próprio período.`,
    );
  const semFilialBase = [inv, abc, mov].filter(
    (d) => d && d.filiais?.length && !d.filiais.includes(filialBase),
  );
  if (semFilialBase.length)
    pend.push(
      `Relatório(s) sem itens da filial ${filialBase}: ${semFilialBase.map((d) => d!.arquivo).join(", ")}. Validar antes de usar o cruzamento.`,
    );
  const emis = [inv?.emissao, abc?.emissao, mov?.emissao].filter(Boolean);
  if (new Set(emis.map((e) => e!.slice(0, 10))).size > 1)
    pend.push(`Relatórios emitidos em datas diferentes (${emis.join(" / ")}).`);
  if (kg.size - descont.size > 0)
    pend.push(
      `${kg.size - descont.size} registro(s) com unidade KG foram excluídos de toda a análise (regra absoluta).`,
    );
  if (descont.size)
    pend.push(
      `${descont.size} produto(s) descontinuado(s) ficaram fora da análise (${[...descont].join(", ")}).`,
    );
  const gFora = gruposInv.filter((g) => g.excluido);
  if (gFora.length)
    pend.push(
      `Grupos do Inventário fora da análise (materiais, não são produtos de venda): ${gFora.map((g) => `${g.nome} (${g.qtd})`).join("; ")}. Ajustável na tela Respostas Tarefas.`,
    );
  pend.push(
    'O campo "Saldo Físico" do Inventário é o saldo informado pelo sistema, e não uma contagem física realizada no depósito.',
  );

  /* ======================= SEÇÕES ======================= */
  const S: Secao[] = [];
  const prodCel = (p: Produto) => [p.codigo, p.nome];
  const sec = (
    n: number,
    id: string,
    titulo: string,
    textos: string[],
    tabelas: Tabela[],
    notas: string[] = [],
  ) => S.push({ n, id, titulo, textos, tabelas, notas });
  const vazio = NENHUM;
  const ordenar = (xs: Produto[]) =>
    [...xs].sort(
      (a, b) =>
        ["critico", "atencao", "monitorar", "indefinido", "normal"].indexOf(a.matriz) -
          ["critico", "atencao", "monitorar", "indefinido", "normal"].indexOf(b.matriz) ||
        (a.saldo ?? 0) - (b.saldo ?? 0),
    );
  const movTxt = (p: Produto) =>
    (p.vendida != null ? `vendida ${f0(p.vendida)}` : "") +
      (p.mov
        ? `${p.vendida != null ? " · " : ""}entradas ${f0(p.mov.entradas)} / saídas ${f0(p.mov.saidas)}`
        : "") || "—";
  const abcTxt = (p: Produto) =>
    p.classe
      ? `${p.classe}${p.classeDia && p.classeRef && p.classeDia !== p.classeRef ? ` (ref. ${p.classeRef})` : ""}`
      : "—";

  const negs = produtos.filter((p) => p.negativo);
  const zers = produtos.filter((p) => p.zerado);
  const mins = produtos.filter((p) => p.abaixoMin);
  const semMin = produtos.filter((p) => p.minimo == null);
  const semMovs = produtos.filter((p) => p.semMov);
  const crits = produtos.filter((p) => p.matriz === "critico");
  const contados = produtos.filter((p) => p.fisico != null);
  const divFis = contados.filter((p) => p.divergencia !== 0);

  // 1. Panorama
  sec(
    1,
    "panorama",
    "Panorama geral",
    [
      `Foram analisados ${produtos.length} produtos elegíveis (sem registros em KG).`,
      "As categorias podem se sobrepor: um mesmo produto pode estar, por exemplo, zerado e abaixo do mínimo.",
    ],
    [
      {
        colunas: ["Indicador", "Quantidade"],
        linhas: [
          ["Produtos analisados", produtos.length],
          ["Estoque negativo", negs.length],
          ["Estoque zerado", zers.length],
          ["Abaixo do estoque mínimo", mins.length],
          ["Sem estoque mínimo cadastrado", semMin.length],
          ["Sem movimentação no período", abc || mov ? semMovs.length : "não apurável"],
          [`Alta movimentação (${cfg.topAlta} maiores)`, alta.length],
          ["Críticos (ação imediata)", crits.length],
          ["Com contagem física informada", contados.length],
          ["Divergência física confirmada", divFis.length],
          [
            "Saldo diferente entre relatórios",
            produtos.filter((p) => p.difRelatorios.length).length,
          ],
        ].map(([a, b]) => ({ celulas: [String(a), typeof b === "number" ? f0(b) : String(b)] })),
      },
    ],
  );

  // 2. Saldo sistêmico e estoque físico (Tarefa 1)
  sec(
    2,
    "fisico",
    "Saldo sistêmico e estoque físico",
    [
      "Fórmula: Divergência = Estoque físico contado − Saldo sistêmico. Positivo = sobra física; negativo = falta física; zero = confere.",
      "Divergência % = Divergência ÷ |Saldo sistêmico| × 100 (não calculada quando o saldo é zero).",
      contados.length
        ? `${contados.length} produto(s) com contagem física informada${dataContagem ? ` em ${dataContagem}` : ""}.`
        : "Nenhuma contagem física foi informada: as divergências ainda precisam ser confirmadas no depósito.",
    ],
    [
      {
        colunas: [
          "Código",
          "Produto",
          "UN",
          "Saldo sistêmico",
          "Físico contado",
          "Divergência",
          "Div. %",
          "Situação",
          "Conferência",
          "Ação",
        ],
        linhas: ordenar(
          produtos.filter(
            (p) => p.fisico != null || p.matriz === "critico" || p.matriz === "atencao",
          ),
        ).map((p) => ({
          celulas: [
            ...prodCel(p),
            p.unidade,
            f2(p.saldo),
            p.fisico == null ? "não contado" : f2(p.fisico),
            sinal(p.divergencia),
            p.divPct == null ? "—" : `${sinal(+p.divPct.toFixed(1))}%`,
            p.divergencia == null
              ? "Aguardando contagem"
              : p.divergencia === 0
                ? "Confere"
                : p.divergencia > 0
                  ? "Sobra física"
                  : "Falta física",
            p.fisico == null ? "Necessária" : p.divergencia ? "Recontar" : "Ok",
            p.divergencia
              ? "Recontar e rastrear movimentações; ajuste só com autorização."
              : p.acao,
          ],
          tom: p.divergencia
            ? p.divergencia < 0
              ? "critico"
              : "atencao"
            : p.fisico != null
              ? "normal"
              : p.matriz,
        })),
        vazio,
      },
    ],
    [
      "Lista: produtos contados e produtos em ação imediata/acompanhar (que precisam de conferência).",
    ],
  );

  // 3. Divergências (Tarefa 2)
  const divs = produtos.filter(
    (p) =>
      (p.divergencia != null && p.divergencia !== 0) ||
      p.difRelatorios.length ||
      p.evidenciaMov.some((e) => e.startsWith("Movimentação não fecha")),
  );
  sec(
    3,
    "divergencias",
    "Divergências entre físico e sistema",
    [
      "Classificação das causas: (1) Causa identificada documentalmente; (2) Hipótese que precisa de investigação; (3) Causa ainda não identificada.",
      "Nenhum ajuste definitivo deve ser feito sem conferência e autorização do responsável.",
    ],
    [
      {
        colunas: [
          "Código",
          "Produto",
          "Saldo sistêmico",
          "Físico",
          "Diferença",
          "Movimentações relacionadas",
          "Causa",
          "Próxima ação",
        ],
        linhas: ordenar(divs).map((p) => {
          const doc = p.evidenciaMov.filter((e) =>
            /ajuste|transfer|negativo em|não fecha/i.test(e),
          );
          const causa = doc.length
            ? `(1) Documental: ${doc[0]}`
            : p.difRelatorios.length
              ? `(2) Hipótese: relatórios divergem (${p.difRelatorios.join("; ")}); podem ter sido emitidos em momentos diferentes ou com filtros diferentes.`
              : `(3) ${CAUSA_NI}`;
          return {
            celulas: [
              ...prodCel(p),
              f2(p.saldo),
              p.fisico == null ? "não contado" : f2(p.fisico),
              p.divergencia != null ? sinal(p.divergencia) : p.difRelatorios.join("; "),
              p.evidenciaMov.join(" | ") || "—",
              causa,
              p.acao,
            ],
            tom: p.matriz,
          };
        }),
        vazio,
      },
    ],
  );

  // 4. Negativos (Tarefa 3)
  sec(
    4,
    "negativos",
    "Estoque negativo",
    ["Produtos com saldo inferior a zero."],
    [
      {
        colunas: [
          "Código",
          "Produto",
          "UN",
          "Saldo",
          "Movimentação",
          "Evidência da divergência",
          "Situação",
          "Ação",
        ],
        linhas: ordenar(negs).map((p) => ({
          celulas: [
            ...prodCel(p),
            p.unidade,
            f0(p.saldo),
            movTxt(p),
            p.evidenciaMov.join(" | ") || CAUSA_NI,
            p.difRelatorios.length
              ? `Crítico · relatórios divergem (${p.difRelatorios.join("; ")}): validar`
              : "Crítico",
            p.acao,
          ],
          tom: "critico",
        })),
        vazio,
      },
    ],
  );

  // 5. Zerados (Tarefa 4)
  const zTom = (p: Produto): Tom =>
    !abc && !mov
      ? "indefinido"
      : p.demanda && (p.classe === "A" || p.classe === "B" || altaSet.has(p.codigo))
        ? "critico"
        : p.demanda || (p.mov?.movs.length ?? 0) > 0
          ? "atencao"
          : "monitorar";
  sec(
    5,
    "zerados",
    "Estoque zerado",
    [
      "🔴 Crítico: zerado com demanda relevante (classe A/B ou alta movimentação) · 🟠 Atenção: zerado com alguma movimentação · 🟡 Monitorar: sem evidência de demanda · ⚪ Sem evidência suficiente.",
      "Saldo zerado no sistema não confirma ausência física: conferir no local.",
    ],
    [
      {
        colunas: ["Código", "Produto", "Saldo", "Movimentação", "ABC", "Situação", "Ação"],
        linhas: zers
          .map((p) => ({ p, t: zTom(p) }))
          .sort(
            (a, b) =>
              ["critico", "atencao", "monitorar", "indefinido"].indexOf(a.t) -
              ["critico", "atencao", "monitorar", "indefinido"].indexOf(b.t),
          )
          .map(({ p, t }) => ({
            celulas: [
              ...prodCel(p),
              f0(p.saldo),
              movTxt(p),
              abcTxt(p),
              `${tomEmoji[t]} ${t === "indefinido" ? "Sem evidência suficiente" : tomTexto[t]}`,
              t === "critico"
                ? "Conferir no local e acompanhar reposição com prioridade."
                : t === "atencao"
                  ? "Conferir no local e acompanhar."
                  : "Monitorar; confirmar fisicamente na próxima conferência.",
            ],
            tom: t,
          })),
        vazio,
      },
    ],
  );

  // 6. Estoque mínimo (Tarefa 5)
  sec(
    6,
    "minimo",
    "Estoque mínimo",
    [
      "Fórmula: Diferença para o mínimo = Estoque atual − Estoque mínimo (negativo = abaixo do mínimo).",
      `Origem do mínimo: ${REFERENCIA_FONTE}. Produtos sem mínimo cadastrado não são classificados como abaixo do mínimo.`,
    ],
    [
      {
        colunas: [
          "Código",
          "Produto",
          "Estoque atual",
          "Estoque mínimo",
          "Origem",
          "Diferença",
          "ABC",
          "Movimentação",
          "Ação",
        ],
        linhas: [...mins]
          .sort(
            (a, b) =>
              Number(b.demanda) - Number(a.demanda) ||
              (a.classe ?? "Z").localeCompare(b.classe ?? "Z") ||
              a.saldo! - a.minimo! - (b.saldo! - b.minimo!),
          )
          .map((p) => ({
            celulas: [
              ...prodCel(p),
              f0(p.saldo),
              f2(p.minimo),
              p.fonteMinimo,
              sinal(p.saldo! - p.minimo!),
              abcTxt(p),
              movTxt(p),
              p.demanda
                ? "Prioridade: abaixo do mínimo com movimentação. Acompanhar reposição."
                : "Abaixo do mínimo sem movimentação: acompanhar.",
            ],
            tom: p.demanda ? (p.classe === "A" ? "critico" : "atencao") : "monitorar",
          })),
        vazio,
      },
    ],
    [
      "Abaixo do mínimo confirmado ≠ cobertura baixa estimada: são análises diferentes (seções 6 e 7).",
    ],
  );

  // 7. Cobertura (Tarefa 6)
  const cobs = produtos.filter((p) => p.cobertura != null);
  sec(
    7,
    "cobertura",
    "Cobertura de estoque",
    [
      "Fórmulas: Média diária = Quantidade vendida (ou saída) no período ÷ dias do período; Cobertura (dias) = Estoque atual ÷ Média diária.",
      `Períodos usados: ${periodos.join(" · ") || "nenhum período disponível"}.`,
      `Faixas de situação (critério de análise SUGERIDO, não é parâmetro oficial do Cronos): até ${C.critico} dias = 🔴; até ${C.atencao} = 🟠; até ${C.monitorar} = 🟡; acima = 🟢.`,
      cobs.length ? "" : COB_NC,
    ].filter(Boolean),
    [
      {
        colunas: [
          "Código",
          "Produto",
          "Estoque",
          "Qtd no período",
          "Fonte / período",
          "Consumo médio/dia",
          "Cobertura estimada",
          "Mínimo",
          "ABC",
          "Situação",
        ],
        linhas: [...cobs]
          .sort((a, b) => a.cobertura! - b.cobertura!)
          .map((p) => {
            const t: Tom =
              p.cobertura! <= C.critico
                ? "critico"
                : p.cobertura! <= C.atencao
                  ? "atencao"
                  : p.cobertura! <= C.monitorar
                    ? "monitorar"
                    : "normal";
            return {
              celulas: [
                ...prodCel(p),
                f0(p.saldo),
                f0(p.qtdConsumida),
                `${p.fonteConsumo} · ${p.periodoConsumo}`,
                f1(p.consumoDia),
                `${f1(p.cobertura)} dias`,
                p.minimo == null ? "sem mínimo" : f2(p.minimo),
                abcTxt(p),
                `${tomEmoji[t]} ${tomTexto[t]}`,
              ],
              tom: t,
            };
          }),
        vazio: COB_NC,
      },
    ],
    [
      `Não calculada para ${produtos.length - cobs.length} produto(s): consumo zero ou sem dados de venda/saída (não se apresenta cobertura artificial).`,
    ],
  );

  // 8. Risco de ruptura (Tarefa 7)
  const riscos = produtos.filter((p) => p.risco && p.risco !== "normal");
  const H = cfg.horizonte;
  sec(
    8,
    "ruptura",
    "Risco de ruptura",
    [
      "🔴 Risco alto · 🟠 Risco moderado · 🟡 Risco baixo · ⚪ Risco não determinável. Critério: saldo, consumo médio, cobertura (faixas sugeridas), estoque mínimo e classe ABC.",
      `Quantidade para cobrir ${H} dias = (Consumo médio/dia × ${H}) − Estoque atual (premissa: consumo do período se mantém; não considera prazo de reposição, que não consta nos relatórios). Não é recomendação de compra.`,
    ],
    [
      {
        colunas: [
          "Código",
          "Produto",
          "Saldo",
          "Consumo/dia",
          "Cobertura",
          "Mínimo",
          "ABC",
          "Risco",
          "Motivo",
          `Qtd p/ ${H} dias`,
          "Ação",
        ],
        linhas: riscos
          .sort(
            (a, b) =>
              ["critico", "atencao", "monitorar", "indefinido"].indexOf(a.risco!) -
                ["critico", "atencao", "monitorar", "indefinido"].indexOf(b.risco!) ||
              (a.cobertura ?? 1e9) - (b.cobertura ?? 1e9),
          )
          .map((p) => ({
            celulas: [
              ...prodCel(p),
              f0(p.saldo),
              f1(p.consumoDia),
              p.cobertura == null ? "—" : `${f1(p.cobertura)} d`,
              p.minimo == null ? "—" : f2(p.minimo),
              abcTxt(p),
              `${tomEmoji[p.risco!]} ${p.risco === "critico" ? "Alto" : p.risco === "atencao" ? "Moderado" : p.risco === "monitorar" ? "Baixo" : "Não determinável"}`,
              p.riscoMotivo,
              p.consumoDia
                ? f0(Math.max(0, Math.ceil(p.consumoDia * H - Math.max(p.saldo ?? 0, 0))))
                : "—",
              p.acao,
            ],
            tom: p.risco!,
          })),
        vazio,
      },
    ],
    ["Não se afirma data de ruptura: os relatórios não trazem prazo de reposição."],
  );

  // 9. Críticos (Tarefa 8)
  sec(
    9,
    "criticos",
    "Produtos críticos",
    [
      "Lista consolidada dos produtos em AÇÃO IMEDIATA, com os motivos encontrados nos dados (a Curva ABC é apoio, não substitui a análise de saldo).",
    ],
    [
      {
        colunas: [
          "Código",
          "Produto",
          "UN",
          "Saldo atual",
          "Motivos (evidências)",
          "Risco identificado",
          "Prioridade",
          "Próxima ação",
        ],
        linhas: ordenar(crits).map((p) => ({
          celulas: [
            ...prodCel(p),
            p.unidade,
            f0(p.saldo),
            p.motivos.join("; "),
            p.riscoMotivo || "Comprometimento da confiabilidade do saldo.",
            "🔴 Ação imediata",
            p.acao,
          ],
          tom: "critico",
        })),
        vazio,
      },
    ],
  );

  // 10. Sem movimentação (Tarefa 9)
  const smTom = (p: Produto): Tom =>
    (p.saldo ?? 0) <= 0
      ? "normal"
      : p.minimo != null && (p.saldo ?? 0) >= p.minimo
        ? "critico"
        : "monitorar";
  sec(
    10,
    "semmov",
    "Produtos sem movimentação",
    [
      "🔴 Estoque parado relevante (saldo ≥ mínimo cadastrado, critério sugerido) · 🟡 Parado com saldo · 🟢 Sem movimentação e sem estoque.",
      "Ausência de registro no período analisado não prova ausência de movimentação e não indica, sozinha, que o produto é obsoleto.",
      abc || mov ? "" : "Não apurável: Curva ABC e Movimentação não enviadas.",
    ].filter(Boolean),
    [
      {
        colunas: ["Código", "Produto", "Estoque atual", "Movimentação", "ABC", "Situação"],
        linhas: semMovs
          .map((p) => ({ p, t: smTom(p) }))
          .sort(
            (a, b) =>
              ["critico", "monitorar", "normal"].indexOf(a.t) -
              ["critico", "monitorar", "normal"].indexOf(b.t),
          )
          .map(({ p, t }) => ({
            celulas: [
              ...prodCel(p),
              f0(p.saldo),
              "sem movimentação no período analisado",
              abcTxt(p),
              t === "critico"
                ? "🔴 Estoque parado relevante — investigar"
                : t === "monitorar"
                  ? "🟡 Estoque parado com saldo — investigar"
                  : "🟢 Sem movimentação e sem estoque",
            ],
            tom: t === "normal" ? "normal" : t,
          })),
        vazio,
      },
    ],
  );

  const abcRel = produtos.filter(
    (p) =>
      p.classe &&
      (p.negativo ||
        p.zerado ||
        p.abaixoMin ||
        p.risco === "critico" ||
        p.risco === "atencao" ||
        altaSet.has(p.codigo) ||
        p.semMov ||
        (p.classeDia && p.classeRef && p.classeDia !== p.classeRef)),
  );
  // 11. Alta movimentação (Tarefa 10)
  sec(
    11,
    "alta",
    "Produtos de alta movimentação e cruzamento da Curva ABC",
    [
      `Critério: as ${cfg.topAlta} maiores quantidades vendidas na Curva ABC (ou saídas da Movimentação, se a ABC não foi enviada). Não é um limite oficial da empresa.`,
      "Classe do dia: participação acumulada no valor vendido da Curva ABC (A até 80%, B até 95%, C restante — critério de análise, a Curva do Cronos não traz a letra).",
      "Classe da Tabela de Referência: apoio complementar para produtos fora da Curva do dia. Divergências entre as duas são apresentadas, sem escolher uma.",
    ],
    [
      {
        titulo: "Alta movimentação (Tarefa 10)",
        colunas: [
          "Código",
          "Produto",
          "Qtd movimentada",
          "Período",
          "Estoque atual",
          "ABC",
          "Cobertura",
          "Situação",
        ],
        linhas: alta.map((p) => ({
          celulas: [
            ...prodCel(p),
            f0(qtdMov(p)),
            p.periodoConsumo,
            f0(p.saldo),
            abcTxt(p),
            p.cobertura == null ? "—" : `${f1(p.cobertura)} d`,
            [
              p.negativo && "negativo",
              p.zerado && "zerado",
              p.abaixoMin && "abaixo do mínimo",
              p.cobertura != null && p.cobertura <= C.atencao && "cobertura baixa",
              p.difRelatorios.length && "diverge entre relatórios",
            ]
              .filter(Boolean)
              .join(", ") || "sem alerta",
          ],
          tom: p.matriz,
        })),
        vazio,
      },
      {
        titulo: "Cruzamento da Curva ABC (Tarefa 11)",
        colunas: [
          "Código",
          "Produto",
          "Classe do dia",
          "Classe ref.",
          "Ordem ABC",
          "Qtd vendida",
          "Condições cruzadas",
        ],
        linhas: [...abcRel]
          .sort(
            (a, b) =>
              (a.classe ?? "Z").localeCompare(b.classe ?? "Z") ||
              (a.ordemAbc ?? 1e9) - (b.ordemAbc ?? 1e9),
          )
          .map((p) => ({
            celulas: [
              ...prodCel(p),
              p.classeDia ?? "—",
              p.classeRef ?? "—",
              p.ordemAbc == null ? "—" : String(p.ordemAbc),
              f0(p.vendida),
              [
                p.negativo && "negativo",
                p.zerado && "zerado",
                p.abaixoMin && "abaixo do mínimo",
                p.risco === "critico" && "risco alto",
                p.risco === "atencao" && "risco moderado",
                altaSet.has(p.codigo) && "alta movimentação",
                p.semMov && "sem movimentação",
                p.classeDia &&
                  p.classeRef &&
                  p.classeDia !== p.classeRef &&
                  "classe diverge da referência",
              ]
                .filter(Boolean)
                .join(", "),
            ],
            tom:
              p.classe === "A" && (p.negativo || p.zerado || p.risco === "critico")
                ? "critico"
                : p.matriz,
          })),
        vazio,
      },
    ],
  );

  // 12. Matriz de prioridade
  const grupos: [Tom, string][] = [
    ["critico", "🔴 AÇÃO IMEDIATA"],
    ["atencao", "🟠 ACOMPANHAR"],
    ["monitorar", "🟡 MONITORAR"],
    ["indefinido", "⚪ NÃO DETERMINÁVEL"],
    ["normal", "🟢 NORMAL"],
  ];
  sec(
    12,
    "matriz",
    "Matriz de prioridade",
    [
      "Ação imediata: negativo, zerado com demanda, risco de ruptura alto ou divergência física confirmada. Acompanhar: risco moderado, abaixo do mínimo, saldos divergentes entre relatórios. Monitorar: risco baixo, zerado sem demanda, estoque parado. Não determinável: sem dados de consumo. Normal: sem evidência de risco.",
    ],
    grupos.map(([t, titulo]) => {
      const xs = produtos.filter((p) => p.matriz === t);
      return {
        titulo: `${titulo} (${xs.length})`,
        colunas: ["Código", "Produto", "Saldo", "Motivos"],
        linhas:
          t === "normal"
            ? [
                {
                  celulas: [
                    "—",
                    `${xs.length} produto(s) sem evidência relevante de risco`,
                    "—",
                    "—",
                  ],
                  tom: "normal" as Tom,
                },
              ]
            : ordenar(xs).map((p) => ({
                celulas: [...prodCel(p), f0(p.saldo), p.motivos.join("; ") || p.riscoMotivo || "—"],
                tom: t,
              })),
        vazio,
      };
    }),
  );

  // 13. Plano de ação
  sec(
    13,
    "plano",
    "Plano de ação",
    [
      "Ações de controle, conferência e investigação. Não inclui compras ou produção, que dependem de dados ausentes nos relatórios (prazo de reposição, decisão comercial).",
    ],
    [
      {
        colunas: ["Prioridade", "Código", "Produto", "Problema", "Evidência", "Ação recomendada"],
        linhas: ordenar(
          produtos.filter((p) => p.matriz === "critico" || p.matriz === "atencao"),
        ).map((p) => ({
          celulas: [
            p.matriz === "critico" ? "🔴 Imediata" : "🟠 Acompanhar",
            ...prodCel(p),
            p.motivos.slice(0, 3).join("; ") || "—",
            (p.evidenciaMov[0] ?? p.riscoMotivo) || `Saldo ${f0(p.saldo)} (${p.fonteSaldo})`,
            p.acao,
          ],
          tom: p.matriz,
        })),
        vazio,
      },
    ],
  );

  // 14. Pendências e observações
  const nomeDiverge = produtos.filter((p) => p.nomeRef && normNome(p.nomeRef) !== normNome(p.nome));
  const refFora = inv ? referencia.filter((r) => !invMap.has(r.codigo) && !kg.has(r.codigo)) : [];
  const atencao = Object.entries(PONTOS_ATENCAO)
    .filter(([c]) => invMap.has(c) || abcMap.has(c) || movMap.has(c))
    .map(([, t]) => t);
  const classDiv = produtos.filter(
    (p) => p.classeDia && p.classeRef && p.classeDia !== p.classeRef,
  );
  sec(
    14,
    "pendencias",
    "Pendências e observações",
    [...avisos, ...pend, ...atencao, AVISO_CABECALHO],
    [
      {
        titulo: `Sem estoque mínimo cadastrado (${semMin.length})`,
        colunas: ["Código", "Produto", "Saldo"],
        linhas: semMin.map((p) => ({ celulas: [...prodCel(p), f0(p.saldo)] })),
        vazio,
      },
      {
        titulo: `Precisam de contagem física (${produtos.filter((p) => p.fisico == null && (p.matriz === "critico" || p.matriz === "atencao")).length})`,
        colunas: ["Código", "Produto", "Saldo", "Motivo"],
        linhas: ordenar(
          produtos.filter(
            (p) => p.fisico == null && (p.matriz === "critico" || p.matriz === "atencao"),
          ),
        ).map((p) => ({
          celulas: [...prodCel(p), f0(p.saldo), p.motivos.join("; ")],
          tom: p.matriz,
        })),
        vazio,
      },
      {
        titulo: `Saldo diferente entre relatórios (${produtos.filter((p) => p.difRelatorios.length).length})`,
        colunas: ["Código", "Produto", "Valores"],
        linhas: produtos
          .filter((p) => p.difRelatorios.length)
          .map((p) => ({
            celulas: [...prodCel(p), p.difRelatorios.join("; ")],
            tom: "atencao" as Tom,
          })),
        vazio,
      },
      {
        titulo: `Nome do relatório diferente da Tabela de Referência (${nomeDiverge.length})`,
        colunas: ["Código", "Nome no relatório", "Nome na tabela"],
        linhas: nomeDiverge.map((p) => ({ celulas: [p.codigo, p.nome, p.nomeRef!] })),
        vazio,
      },
      {
        titulo: `Classe do dia diferente da Tabela de Referência (${classDiv.length})`,
        colunas: ["Código", "Produto", "Classe do dia", "Classe ref."],
        linhas: classDiv.map((p) => ({ celulas: [...prodCel(p), p.classeDia!, p.classeRef!] })),
        vazio,
      },
      {
        titulo: `Nos relatórios de vendas/movimentação, mas fora do Inventário (${foraInv.length})`,
        colunas: ["Código", "Produto"],
        linhas: foraInv.map((c) => ({
          celulas: [c, abcMap.get(c)?.nome ?? movMap.get(c)?.nome ?? ""],
        })),
        vazio,
      },
      {
        titulo: `Na Tabela de Referência, mas fora do Inventário (${refFora.length})`,
        colunas: ["Código", "Produto"],
        linhas: refFora.map((r) => ({ celulas: [r.codigo, r.nome] })),
        vazio,
      },
      ...(nfLinhas.length
        ? [
            {
              titulo: `NF-e / MDF-e × Movimentação (${nfLinhas.length})`,
              colunas: [
                "Documento",
                "Emissão",
                "Operação",
                "Parceiro / NF-e",
                "Produtos / NFs",
                "Cruzamento",
              ],
              linhas: nfLinhas,
            },
          ]
        : []),
    ],
  );

  // 15. Conclusão executiva
  const nomes = (xs: Produto[], n = 6) =>
    xs
      .slice(0, n)
      .map((p) => `${p.codigo} ${p.nome}`)
      .join("; ") + (xs.length > n ? ` e mais ${xs.length - n}` : "");
  const altoRisco = produtos.filter((p) => p.risco === "critico" && !p.negativo);
  sec(
    15,
    "conclusao",
    "Conclusão executiva",
    [
      `🔴 Principais riscos: ${negs.length} produto(s) com saldo negativo${negs.length ? ` (${nomes(ordenar(negs))})` : ""}; ${zers.filter((p) => p.demanda).length} zerado(s) com demanda; ${altoRisco.length} com risco alto de ruptura${altoRisco.length ? ` (${nomes(altoRisco)})` : ""}.`,
      `🟠 Acompanhar: ${mins.length} abaixo do mínimo cadastrado; ${produtos.filter((p) => p.risco === "atencao").length} com risco moderado; ${produtos.filter((p) => p.difRelatorios.length).length} com saldo divergente entre relatórios.`,
      `🟡 Monitorar: ${produtos.filter((p) => p.matriz === "monitorar").length} produto(s), incluindo ${semMovs.filter((p) => (p.saldo ?? 0) > 0).length} com estoque sem movimentação no período analisado.`,
      `🟢 Situação geral: ${produtos.filter((p) => p.matriz === "normal").length} de ${produtos.length} produtos sem evidência relevante de risco nos dados analisados.`,
      `🛠️ Principais ações: conferir fisicamente os ${crits.length} produto(s) em ação imediata, rastrear no Cronos as movimentações dos negativos, acompanhar a reposição dos itens abaixo do mínimo e validar os saldos divergentes entre relatórios.${contados.length ? "" : " Registrar as contagens físicas para confirmar as divergências."}`,
    ],
    [],
  );

  const whatsapp = resumoWhatsapp({
    dataRef,
    filial,
    produtos,
    negs,
    zers,
    mins,
    crits,
    divFis,
    altoRisco,
    periodos,
  });

  return {
    cab: { data: dataRef, filial, periodo: periodos.join(" · ") || "não identificado", relatorios },
    grupos: gruposInv,
    produtos,
    secoes: S,
    whatsapp,
    avisos,
  };
}

/* ------------------------------ WhatsApp ------------------------------ */

function resumoWhatsapp(d: {
  dataRef: string;
  filial: string;
  produtos: Produto[];
  negs: Produto[];
  zers: Produto[];
  mins: Produto[];
  crits: Produto[];
  divFis: Produto[];
  altoRisco: Produto[];
  periodos: string[];
}) {
  const lista = (xs: Produto[], n = 8, extra?: (p: Produto) => string) =>
    xs.length
      ? xs
          .slice(0, n)
          .map(
            (p) => `• ${p.codigo} — ${p.nome}: ${extra ? extra(p) : `${f0(p.saldo)} ${p.unidade}`}`,
          )
          .join("\n") + (xs.length > n ? `\n• … e mais ${xs.length - n}` : "")
      : "• Nenhum";
  const zd = d.zers.filter((p) => p.demanda);
  return `📦 *RESPOSTAS TAREFAS — CONTROLE DIÁRIO DE ESTOQUE*
Produtos Primavera — RN / Vendas
📅 ${d.dataRef} · ${d.filial}
🗓️ ${d.periodos.join(" · ") || "período não identificado"}

📊 *Situação geral*
${d.produtos.length} produtos analisados (sem KG)
🔴 Ação imediata: ${d.crits.length}
🟠 Acompanhar: ${d.produtos.filter((p) => p.matriz === "atencao").length}
🟡 Monitorar: ${d.produtos.filter((p) => p.matriz === "monitorar").length}

🔴 *Negativos (${d.negs.length})*
${lista(d.negs)}

⚠️ *Zerados com demanda (${zd.length})*
${lista(zd, 8, (p) => `vendida ${f0(p.vendida ?? p.mov?.saidas)} no período`)}

📉 *Abaixo do mínimo (${d.mins.length})*
${lista(
  d.mins.filter((p) => p.demanda),
  8,
  (p) => `${f0(p.saldo)} / mín. ${f0(p.minimo)}`,
)}

🚨 *Risco alto de ruptura (${d.altoRisco.length})*
${lista(d.altoRisco, 8, (p) => p.riscoMotivo)}

🔍 *Divergências físicas para conferir (${d.divFis.length})*
${lista(d.divFis, 8, (p) => `sistema ${f0(p.saldo)} × físico ${f0(p.fisico)} (${sinal(p.divergencia)})`)}

🛠️ *Ações*
• Conferir fisicamente os itens em ação imediata
• Rastrear no Cronos as saídas dos negativos
• Acompanhar reposição dos itens abaixo do mínimo
• Nenhum ajuste sem conferência e autorização`;
}

export { tipoMovLabel };
