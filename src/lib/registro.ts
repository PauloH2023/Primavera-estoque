/**
 * ============================================================================
 * PRIMAVERA Estoque — registro.ts
 * ----------------------------------------------------------------------------
 * Registro do Mês: tudo o que o auxiliar fez no mês, num lugar só.
 *
 *   1. Anotações MANUAIS (campo livre): criar, editar, marcar feito/pendente
 *      e cancelar com motivo. Nada é apagado; tudo fica no histórico.
 *   2. Atividades AUTOMÁTICAS que o app já registra: ajustes, pallets,
 *      conferências, inventários e importações do Chronos.
 *   3. Download do mês em Excel e PDF (resumo por tipo + lista detalhada).
 * ============================================================================
 */
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { limpar } from "./analise/pdf";
import {
  getState,
  setState,
  uid,
  TIPOS_REGISTRO,
  type RegistroManual,
  type State,
  type TipoRegistro,
} from "./store";

const agora = () => new Date().toISOString();
const usuario = () => getState().rules.usuario || "Auxiliar de Logística";

/* ======================= 1. ANOTAÇÕES MANUAIS ======================= */

export type DadosRegistro = {
  data: string;
  tipo: TipoRegistro;
  codigo: string;
  produto: string;
  unidade: string;
  quantidade: number | null;
  documento: string;
  descricao: string;
  situacao: "feito" | "pendente";
};

/** Confere os dados antes de salvar. Devolve a mensagem de erro, ou null se está tudo certo. */
export function validarRegistro(d: DadosRegistro): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data)) return "Informe a data da atividade.";
  if (!TIPOS_REGISTRO.includes(d.tipo)) return "Escolha o tipo da atividade.";
  if (d.quantidade !== null && !Number.isFinite(d.quantidade))
    return "A quantidade precisa ser um número.";
  if (!d.descricao.trim() && !d.documento.trim() && !d.produto.trim())
    return "Escreva pelo menos uma descrição, um documento ou um produto.";
  return null;
}

export function criarRegistro(d: DadosRegistro): string {
  const erro = validarRegistro(d);
  if (erro) throw new Error(erro);
  const r: RegistroManual = {
    id: uid(),
    ...limparDados(d),
    criadoEm: agora(),
    criadoPor: usuario(),
    historico: [{ data: agora(), usuario: usuario(), acao: "Registrado" }],
  };
  setState((s) => ({ ...s, registros: [r, ...s.registros] }));
  return r.id;
}

/** Edita uma anotação, guardando no histórico o que mudou. */
export function editarRegistro(id: string, d: DadosRegistro) {
  const erro = validarRegistro(d);
  if (erro) throw new Error(erro);
  const novo = limparDados(d);
  setState((s) => ({
    ...s,
    registros: s.registros.map((r) => {
      if (r.id !== id) return r;
      const mudou = (Object.keys(novo) as (keyof typeof novo)[])
        .filter((k) => String(r[k] ?? "") !== String(novo[k] ?? ""))
        .map((k) => `${k}: "${r[k] ?? ""}" → "${novo[k] ?? ""}"`);
      if (!mudou.length) return r;
      return {
        ...r,
        ...novo,
        historico: [
          ...r.historico,
          { data: agora(), usuario: usuario(), acao: `Editado · ${mudou.join(" · ")}` },
        ],
      };
    }),
  }));
}

/** Alterna entre feito e pendente. */
export function alternarSituacao(id: string) {
  setState((s) => ({
    ...s,
    registros: s.registros.map((r) => {
      if (r.id !== id || r.situacao === "cancelado") return r;
      const situacao = r.situacao === "feito" ? "pendente" : "feito";
      return {
        ...r,
        situacao,
        historico: [
          ...r.historico,
          { data: agora(), usuario: usuario(), acao: `Marcado como ${situacao}` },
        ],
      };
    }),
  }));
}

/** Cancela (nunca apaga). O motivo é obrigatório. */
export function cancelarRegistro(id: string, motivo: string) {
  if (!motivo.trim()) throw new Error("Informe o motivo do cancelamento.");
  setState((s) => ({
    ...s,
    registros: s.registros.map((r) =>
      r.id !== id || r.situacao === "cancelado"
        ? r
        : {
            ...r,
            situacao: "cancelado",
            historico: [
              ...r.historico,
              { data: agora(), usuario: usuario(), acao: `Cancelado · motivo: ${motivo.trim()}` },
            ],
          },
    ),
  }));
}

/** Desfaz o cancelamento (volta como pendente). */
export function reabrirRegistro(id: string) {
  setState((s) => ({
    ...s,
    registros: s.registros.map((r) =>
      r.id !== id || r.situacao !== "cancelado"
        ? r
        : {
            ...r,
            situacao: "pendente",
            historico: [
              ...r.historico,
              { data: agora(), usuario: usuario(), acao: "Reaberto (volta como pendente)" },
            ],
          },
    ),
  }));
}

function limparDados(d: DadosRegistro) {
  return {
    data: d.data,
    tipo: d.tipo,
    codigo: d.codigo.trim(),
    produto: d.produto.trim(),
    unidade: d.unidade.trim(),
    quantidade: d.quantidade,
    documento: d.documento.trim(),
    descricao: d.descricao.trim(),
    situacao: d.situacao,
  };
}

/* ======================= 2. ATIVIDADES DO MÊS ======================= */

/** Uma linha do Registro do Mês, venha ela de anotação manual ou do próprio app. */
export type Atividade = {
  id: string;
  data: string; // ISO (data e hora) ou AAAA-MM-DD
  tipo: TipoRegistro;
  origem: "manual" | "automatico";
  codigo: string;
  produto: string;
  quantidade: number | null;
  unidade: string;
  documento: string;
  descricao: string;
  situacao: "feito" | "pendente" | "cancelado";
  usuario: string;
};

/** "2026-12" a partir de uma data ISO ou AAAA-MM-DD. */
export const mesDe = (iso: string) => iso.slice(0, 7);

/** Mês atual no formato AAAA-MM (horário local). */
export function mesAtual() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Hoje no formato AAAA-MM-DD (horário local). */
export function hoje() {
  const d = new Date();
  return `${mesAtual()}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Junta as anotações manuais com o que o app registrou sozinho no mês. */
export function atividadesDoMes(s: State, mes: string): Atividade[] {
  const lista: Atividade[] = [];

  for (const r of s.registros) {
    if (mesDe(r.data) !== mes) continue;
    lista.push({
      id: r.id,
      data: r.data,
      tipo: r.tipo,
      origem: "manual",
      codigo: r.codigo,
      produto: r.produto,
      quantidade: r.quantidade,
      unidade: r.unidade,
      documento: r.documento,
      descricao: r.descricao,
      situacao: r.situacao,
      usuario: r.criadoPor,
    });
  }

  // Ajustes: cada passo do histórico vira uma linha
  for (const a of s.ajustes) {
    a.historico.forEach((h, i) => {
      if (mesDe(h.data) !== mes) return;
      const lancado = h.acao.startsWith("Lançado no Chronos");
      lista.push({
        id: `aj-${a.id}-${i}`,
        data: h.data,
        tipo: lancado ? "Lançamento no Chronos" : "Ajuste",
        origem: "automatico",
        codigo: a.codigo,
        produto: a.nome,
        quantidade: a.diferenca,
        unidade: a.unidade,
        documento: "",
        descricao: `Ajuste: ${h.acao}`,
        situacao: "feito",
        usuario: h.usuario,
      });
    });
  }

  // Fichas de recebimento (Produção → Estoque): finalizada e lançada no Cronos
  for (const f of s.recebimentos ?? []) {
    for (const h of f.historico) {
      if (mesDe(h.data) !== mes) continue;
      const lancada = /Cronos/i.test(h.acao);
      if (!lancada && !/finalizada/i.test(h.acao)) continue;
      for (const i of f.itens)
        lista.push({
          id: `fr-${f.id}-${i.id}-${lancada ? "l" : "f"}`,
          data: h.data,
          tipo: lancada ? "Lançamento no Chronos" : "Produção → Estoque",
          origem: "automatico",
          codigo: i.codigo,
          produto: i.nome,
          quantidade: i.totalUN,
          unidade: "UN",
          documento: f.numero,
          descricao: `Ficha de recebimento · ${Object.entries(i.qtd)
            .filter(([, q]) => q)
            .map(([e, q]) => `${q} ${e}`)
            .join(" / ")}`,
          situacao: "feito",
          usuario: h.usuario,
        });
    }
  }

  // Pallets da produção: cada mudança de status
  for (const p of s.pallets) {
    p.historico.forEach((h, i) => {
      if (mesDe(h.data) !== mes) return;
      lista.push({
        id: `pl-${p.id}-${i}`,
        data: h.data,
        tipo: h.status === "lancado" ? "Lançamento no Chronos" : "Produção → Estoque",
        origem: "automatico",
        codigo: p.codigo,
        produto: p.nome,
        quantidade: p.conferida ?? p.quantidade,
        unidade: p.unidade,
        documento: p.etiqueta ? `Pallet ${p.etiqueta}` : "",
        descricao: `Pallet ${h.status}${h.obs ? ` · ${h.obs}` : ""}`,
        situacao: "feito",
        usuario: h.usuario,
      });
    });
  }

  // Conferências finalizadas
  for (const c of s.conferencias) {
    if (c.status !== "finalizada" || !c.fim || mesDe(c.fim) !== mes) continue;
    const difs = c.itens.filter((i) => i.fisico !== i.sistema).length;
    lista.push({
      id: `cf-${c.id}`,
      data: c.fim,
      tipo: "Conferência",
      origem: "automatico",
      codigo: "",
      produto: "",
      quantidade: c.itens.length,
      unidade: "itens",
      documento: "",
      descricao: `Conferência finalizada · ${c.itens.length} itens contados · ${difs} com diferença${c.observacao ? ` · ${c.observacao}` : ""}`,
      situacao: "feito",
      usuario: c.usuario,
    });
  }

  // Inventários: abertura e finalização
  for (const inv of s.inventarios) {
    if (mesDe(inv.criadoEm) === mes)
      lista.push({
        id: `iv-${inv.id}-a`,
        data: inv.criadoEm,
        tipo: "Inventário / Contagem",
        origem: "automatico",
        codigo: "",
        produto: "",
        quantidade: inv.itens.length,
        unidade: "itens",
        documento: inv.nome,
        descricao: `Inventário ${inv.tipo} aberto`,
        situacao: "feito",
        usuario: inv.usuario,
      });
    if (inv.finalizadoEm && mesDe(inv.finalizadoEm) === mes)
      lista.push({
        id: `iv-${inv.id}-f`,
        data: inv.finalizadoEm,
        tipo: "Inventário / Contagem",
        origem: "automatico",
        codigo: "",
        produto: "",
        quantidade: inv.itens.length,
        unidade: "itens",
        documento: inv.nome,
        descricao: `Inventário ${inv.tipo} finalizado`,
        situacao: "feito",
        usuario: inv.usuario,
      });
  }

  // Avarias e devoluções registradas
  for (const o of s.ocorrencias) {
    if (mesDe(o.criadoEm) !== mes) continue;
    lista.push({
      id: `oc-${o.id}`,
      data: o.criadoEm,
      tipo: o.tipo === "avaria" ? "Avaria" : "Devolução",
      origem: "automatico",
      codigo: o.itens.length === 1 ? (o.itens[0]?.codigo ?? "") : "",
      produto: o.itens.map((i) => i.nome).join(", "),
      quantidade: o.itens.length,
      unidade: "produto(s)",
      documento: `${o.numero} · NF ${o.nf}`,
      descricao: `${o.tipo === "avaria" ? "Avaria registrada" : "Devolução registrada"} · ${o.clienteNome}${o.status === "cancelada" ? " · CANCELADA" : ""}`,
      situacao: o.status === "cancelada" ? "cancelado" : "feito",
      usuario: o.criadoPor,
    });
  }

  // Importações de relatórios do Chronos
  for (const im of s.importacoes) {
    if (mesDe(im.data) !== mes) continue;
    lista.push({
      id: `im-${im.id}`,
      data: im.data,
      tipo: "Importação do Chronos",
      origem: "automatico",
      codigo: "",
      produto: "",
      quantidade: im.registros,
      unidade: "registros",
      documento: im.arquivo,
      descricao: `Importação ${im.tipo} · ${im.novos} novos · ${im.atualizados} atualizados${im.erros.length ? ` · ${im.erros.length} erros` : ""}`,
      situacao: "feito",
      usuario: im.usuario,
    });
  }

  return lista.sort((a, b) => b.data.localeCompare(a.data));
}

/** Resumo por tipo (cancelados ficam de fora). */
export function resumoPorTipo(lista: Atividade[]) {
  const validos = lista.filter((a) => a.situacao !== "cancelado");
  return TIPOS_REGISTRO.map((tipo) => {
    const doTipo = validos.filter((a) => a.tipo === tipo);
    return {
      tipo,
      total: doTipo.length,
      feitos: doTipo.filter((a) => a.situacao === "feito").length,
      pendentes: doTipo.filter((a) => a.situacao === "pendente").length,
      manuais: doTipo.filter((a) => a.origem === "manual").length,
    };
  }).filter((r) => r.total > 0);
}

/* ======================= 3. DOWNLOAD DO MÊS ======================= */

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "dezembro de 2026" */
export function nomeMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[(m ?? 1) - 1] ?? ""} de ${a}`;
}

/** Data para exibir: 08/12/2026 ou 08/12/2026 14:30 quando tem hora. */
export function dataBr(iso: string) {
  const [a, m, d] = iso.slice(0, 10).split("-");
  if (iso.length <= 10) return `${d}/${m}/${a}`;
  const t = new Date(iso);
  return `${d}/${m}/${a} ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
}

const situacaoLabel = { feito: "Feito", pendente: "Pendente", cancelado: "Cancelado" } as const;

function linhasDetalhe(lista: Atividade[]) {
  return lista
    .filter((a) => a.situacao !== "cancelado")
    .slice()
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((a) => ({
      Data: dataBr(a.data),
      Tipo: a.tipo,
      Origem: a.origem === "manual" ? "Manual" : "Automático",
      Código: a.codigo,
      Produto: a.produto,
      Quantidade: a.quantidade ?? "",
      Unidade: a.unidade,
      Documento: a.documento,
      Descrição: a.descricao,
      Situação: situacaoLabel[a.situacao],
      Responsável: a.usuario,
    }));
}

/** Baixa o mês em Excel: aba Resumo + aba Detalhado. */
export function baixarExcelMes(s: State, mes: string) {
  const lista = atividadesDoMes(s, mes);
  const resp = s.rules.usuario || "Auxiliar de Logística";
  const cab = [
    ["REGISTRO DO MÊS — PRIMAVERA ESTOQUE"],
    ["Período", nomeMes(mes)],
    ["Responsável", resp],
    ["Emitido em", new Date().toLocaleString("pt-BR")],
    [],
    ["Tipo", "Total", "Feitos", "Pendentes", "Anotados à mão"],
    ...resumoPorTipo(lista).map((r) => [r.tipo, r.total, r.feitos, r.pendentes, r.manuais]),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cab), "Resumo");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasDetalhe(lista)), "Detalhado");
  XLSX.writeFile(wb, `registro-do-mes-${mes}.xlsx`);
}

/** Monta o PDF do mês (separado do download para poder testar). */
export function montarPdfMes(s: State, mes: string) {
  const lista = atividadesDoMes(s, mes);
  const resp = s.rules.usuario || "Auxiliar de Logística";
  const VINHO: [number, number, number] = [92, 26, 34];
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  const cabecalho = () => {
    doc.setFillColor(...VINHO);
    doc.rect(0, 0, w, 14, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(limpar("REGISTRO DO MÊS — PRIMAVERA ESTOQUE"), 10, 9);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(limpar(`Período: ${nomeMes(mes)} · Responsável: ${resp}`), w - 10, 9, {
      align: "right",
    });
    doc.setTextColor(0, 0, 0);
  };

  cabecalho();
  doc.setFontSize(9);
  doc.text(
    limpar(
      `Emitido em ${new Date().toLocaleString("pt-BR")} · Cancelados não entram neste relatório.`,
    ),
    10,
    21,
  );

  const resumo = resumoPorTipo(lista);
  autoTable(doc, {
    startY: 25,
    head: [["Tipo", "Total", "Feitos", "Pendentes", "Anotados à mão"]],
    body: resumo.length
      ? resumo.map((r) => [limpar(r.tipo), r.total, r.feitos, r.pendentes, r.manuais])
      : [["Nenhuma atividade neste mês", "", "", "", ""]],
    headStyles: { fillColor: VINHO },
    styles: { fontSize: 8 },
    margin: { top: 18, left: 10, right: 10 },
    tableWidth: 150,
  });

  const det = linhasDetalhe(lista);
  if (det.length) {
    autoTable(doc, {
      startY:
        ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40) +
        8,
      head: [["Data", "Tipo", "Origem", "Produto", "Qtd.", "Documento", "Descrição", "Situação"]],
      body: det.map((l) => [
        l.Data,
        limpar(l.Tipo),
        l.Origem,
        limpar([l.Código, l.Produto].filter(Boolean).join(" · ")),
        `${l.Quantidade}${l.Unidade ? ` ${l.Unidade}` : ""}`,
        limpar(String(l.Documento)),
        limpar(l.Descrição),
        l.Situação,
      ]),
      headStyles: { fillColor: VINHO },
      styles: { fontSize: 7, cellPadding: 1.5 },
      columnStyles: {
        0: { cellWidth: 24 },
        1: { cellWidth: 30 },
        2: { cellWidth: 18 },
        4: { cellWidth: 18 },
        7: { cellWidth: 16 },
      },
      margin: { top: 18, left: 10, right: 10 },
      willDrawPage: cabecalho,
    });
  }

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(110, 110, 110);
    doc.text(
      limpar(`Gerado pelo Primavera Estoque em ${new Date().toLocaleString("pt-BR")}`),
      10,
      h - 6,
    );
    doc.text(`Página ${i} de ${n}`, w - 10, h - 6, { align: "right" });
  }
  return doc;
}

export function baixarPdfMes(s: State, mes: string) {
  montarPdfMes(s, mes).save(`registro-do-mes-${mes}.pdf`);
}
