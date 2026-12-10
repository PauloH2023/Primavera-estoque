/**
 * ============================================================================
 * Ficha de contagem de mercadorias recebidas (Produção → Estoque)
 * ----------------------------------------------------------------------------
 * Igual à ficha de papel: data, turno/hora, produtos e quantidades em
 * FD / PCT / CX / UN. O app soma tudo em UNIDADES usando quantas UN tem cada
 * embalagem do produto (tabela de conversão). Se a conversão ainda não existir
 * (o suporte do Cronos ainda vai mandar), a tela pergunta uma vez e guarda.
 * Fluxo: aberta → finalizada → lançada no Cronos. Nada é apagado.
 * ============================================================================
 */
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { limpar } from "./analise/pdf";
import { embalagensDoProduto, fichaDe, normalizarUnid, salvarFicha } from "./fichas";
import {
  getState,
  setState,
  uid,
  type EmbalagemRecebida,
  type FichaRecebimento,
  type ItemRecebimento,
  type Product,
} from "./store";

export const EMBALAGENS_RECEBIDAS: EmbalagemRecebida[] = ["FD", "PCT", "CX", "UN"];
export const nomeEmbalagem: Record<EmbalagemRecebida, string> = {
  FD: "Fardo",
  PCT: "Pacote",
  CX: "Caixa",
  UN: "Unidade",
};
/** Chave usada na tabela de conversão do produto. */
const chaveConversao: Record<Exclude<EmbalagemRecebida, "UN">, string> = {
  FD: "FD-E",
  PCT: "PCT",
  CX: "CX",
};

const usuario = () => getState().rules.usuario || "Auxiliar de Logística";
const agora = () => new Date().toISOString();
export const horaAgora = () =>
  new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
export function turnoAgora(): FichaRecebimento["turno"] {
  const h = new Date().getHours();
  return h < 12 ? "Manhã" : h < 18 ? "Tarde" : "Noite";
}
const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Embalagem lida no código de barras → coluna da ficha. */
export function colunaDaEmbalagem(unid: string | null): EmbalagemRecebida {
  const u = normalizarUnid(unid ?? "UN");
  if (u === "FD-E" || u === "FD" || u.startsWith("FD")) return "FD";
  if (/^(P\d+|PCT|PC|PCT-?\d+)$/.test(u)) return "PCT";
  if (u.startsWith("CX")) return "CX";
  return "UN";
}

/** Quantas UN tem 1 embalagem do produto (null = ainda não informado). */
export function fatorEmbalagem(p: Pick<Product, "codigo" | "unidade">, e: EmbalagemRecebida) {
  if (e === "UN") return 1;
  const f = fichaDe(p.codigo);
  const direto = f.conversoes[chaveConversao[e]] ?? (e === "FD" ? f.conversoes["FD"] : undefined);
  if (direto) return direto;
  // Se o produto tiver só um tamanho dessa embalagem (ex.: só P15), usa ele
  const doTipo = embalagensDoProduto(p.unidade, f).filter(
    (x) => x.fator && colunaDaEmbalagem(x.unid) === e,
  );
  return doTipo.length === 1 ? doTipo[0]!.fator : null;
}

/** Guarda "1 FD de X = N UN" na tabela de conversão do produto. */
export function definirFator(
  codigo: string,
  e: Exclude<EmbalagemRecebida, "UN">,
  n: number,
): string | null {
  if (!Number.isFinite(n) || n <= 0) return "Informe quantas unidades (maior que zero).";
  const f = fichaDe(codigo);
  try {
    salvarFicha(
      codigo,
      {
        codigos: f.codigos,
        conversoes: { ...f.conversoes, [chaveConversao[e]]: n },
        endereco: f.endereco,
        maximo: f.maximo,
        observacao: f.observacao,
      },
      "Ficha de recebimento",
    );
    return null;
  } catch (er) {
    return (er as Error).message;
  }
}

/** Total do item em UN; ou quais embalagens ainda não têm conversão. */
export function totalItem(it: Pick<ItemRecebimento, "codigo" | "unidade" | "qtd">) {
  let total = 0;
  const faltam: EmbalagemRecebida[] = [];
  for (const e of EMBALAGENS_RECEBIDAS) {
    const q = it.qtd[e] ?? 0;
    if (!q) continue;
    const f = fatorEmbalagem(it, e);
    if (f == null) faltam.push(e);
    else total += q * f;
  }
  return { total: faltam.length ? null : Math.round(total * 1000) / 1000, faltam };
}

const zero = (): Record<EmbalagemRecebida, number> => ({ FD: 0, PCT: 0, CX: 0, UN: 0 });

function proximoNumero(lista: FichaRecebimento[]) {
  const ano = new Date().getFullYear();
  const n = lista.filter((f) => f.numero.startsWith(`FR-${ano}-`)).length + 1;
  return `FR-${ano}-${String(n).padStart(4, "0")}`;
}

const alterar = (id: string, fn: (f: FichaRecebimento) => FichaRecebimento) =>
  setState((s) => ({ ...s, recebimentos: s.recebimentos.map((f) => (f.id === id ? fn(f) : f)) }));

/** Abre uma ficha nova (ou devolve a que já está aberta). */
export function abrirFicha(turno = turnoAgora()): string {
  const aberta = getState().recebimentos.find((f) => f.status === "aberta");
  if (aberta) return aberta.id;
  const id = uid();
  setState((s) => ({
    ...s,
    recebimentos: [
      {
        id,
        numero: proximoNumero(s.recebimentos),
        data: hojeISO(),
        turno,
        responsavel: usuario(),
        origem: "Produção",
        destino: "Estoque",
        itens: [],
        observacao: "",
        status: "aberta",
        criadoEm: agora(),
        historico: [{ data: agora(), usuario: usuario(), acao: "Ficha aberta" }],
      },
      ...s.recebimentos,
    ],
  }));
  return id;
}

export function editarCabecalho(
  id: string,
  d: Partial<Pick<FichaRecebimento, "data" | "turno" | "observacao">>,
) {
  alterar(id, (f) => (f.status === "aberta" ? { ...f, ...d } : f));
}

/** Soma quantidades a um produto da ficha (cria a linha se não existir). */
export function somarItem(
  id: string,
  p: Product,
  qtd: Partial<Record<EmbalagemRecebida, number>>,
  pallets = 0,
) {
  alterar(id, (f) => {
    if (f.status !== "aberta") return f;
    const existe = f.itens.find((i) => i.codigo === p.codigo);
    const somado = (base: Record<EmbalagemRecebida, number>) => {
      const q = { ...base };
      for (const e of EMBALAGENS_RECEBIDAS) q[e] = +(q[e] + (qtd[e] ?? 0)).toFixed(3);
      return q;
    };
    const itens = existe
      ? f.itens.map((i) =>
          i.codigo === p.codigo
            ? { ...i, qtd: somado(i.qtd), pallets: (i.pallets ?? 0) + pallets }
            : i,
        )
      : [
          ...f.itens,
          {
            id: uid(),
            hora: horaAgora(),
            codigo: p.codigo,
            nome: p.nome,
            unidade: p.unidade,
            qtd: somado(zero()),
            pallets,
            totalUN: null,
          },
        ];
    return { ...f, itens };
  });
}

/** Troca a quantidade de uma embalagem (edição direta na linha). */
export function definirQtd(id: string, itemId: string, e: EmbalagemRecebida, n: number) {
  alterar(id, (f) =>
    f.status !== "aberta"
      ? f
      : {
          ...f,
          itens: f.itens.map((i) =>
            i.id === itemId ? { ...i, qtd: { ...i.qtd, [e]: Math.max(0, n || 0) } } : i,
          ),
        },
  );
}

/** Quantos pallets chegaram de um produto da ficha. */
export function definirPallets(id: string, itemId: string, n: number) {
  alterar(id, (f) =>
    f.status !== "aberta"
      ? f
      : {
          ...f,
          itens: f.itens.map((i) =>
            i.id === itemId ? { ...i, pallets: Math.max(0, Math.round(n || 0)) } : i,
          ),
        },
  );
}

/** Total de pallets da ficha. */
export const palletsFicha = (f: FichaRecebimento) =>
  f.itens.reduce((t, i) => t + (i.pallets ?? 0), 0);

/** Total em UN da ficha (congelado se finalizada). */
export const unidadesFicha = (f: FichaRecebimento) =>
  f.itens.reduce((t, i) => t + (i.totalUN ?? totalItem(i).total ?? 0), 0);

/**
 * Recebimentos por dia (fichas finalizadas ou lançadas) — para o gráfico do painel.
 * Últimos `dias` dias, inclusive os dias sem recebimento (barra zero).
 */
export function recebimentosPorDia(fichas: FichaRecebimento[], dias = 14) {
  const mapa = new Map<string, { pallets: number; unidades: number; fichas: number }>();
  for (const f of fichas) {
    if (f.status === "aberta") continue;
    const m = mapa.get(f.data) ?? { pallets: 0, unidades: 0, fichas: 0 };
    m.pallets += palletsFicha(f);
    m.unidades += unidadesFicha(f);
    m.fichas += 1;
    mapa.set(f.data, m);
  }
  const out: { dia: string; data: string; pallets: number; unidades: number; fichas: number }[] =
    [];
  const hoje = new Date();
  for (let k = dias - 1; k >= 0; k--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - k);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const m = mapa.get(iso) ?? { pallets: 0, unidades: 0, fichas: 0 };
    out.push({ dia: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, data: iso, ...m });
  }
  return out;
}

export function removerItem(id: string, itemId: string) {
  alterar(id, (f) =>
    f.status !== "aberta" ? f : { ...f, itens: f.itens.filter((i) => i.id !== itemId) },
  );
}

/** O que impede de finalizar (lista vazia = pode finalizar). */
export function pendenciasFicha(f: FichaRecebimento): string[] {
  const p: string[] = [];
  if (!f.itens.length) p.push("Inclua pelo menos um produto.");
  for (const i of f.itens) {
    const t = totalItem(i);
    if (t.faltam.length)
      p.push(`${i.nome}: falta informar quantas UN tem 1 ${t.faltam.join(" / 1 ")}.`);
    else if (!t.total) p.push(`${i.nome}: quantidade zerada.`);
  }
  return p;
}

/** Finaliza: congela os totais em UN. */
export function finalizarFicha(id: string) {
  const f = getState().recebimentos.find((x) => x.id === id);
  if (!f) return "Ficha não encontrada.";
  const pend = pendenciasFicha(f);
  if (pend.length) return pend.join(" ");
  alterar(id, (x) => ({
    ...x,
    status: "finalizada",
    itens: x.itens.map((i) => ({ ...i, totalUN: totalItem(i).total })),
    historico: [...x.historico, { data: agora(), usuario: usuario(), acao: "Ficha finalizada" }],
  }));
  return null;
}

export function marcarLancada(id: string) {
  alterar(id, (f) =>
    f.status !== "finalizada"
      ? f
      : {
          ...f,
          status: "lancada",
          historico: [
            ...f.historico,
            { data: agora(), usuario: usuario(), acao: "Entrada lançada no Cronos" },
          ],
        },
  );
}

/** Ficha aberta e vazia pode ser descartada (não tem informação a perder). */
export function descartarFichaVazia(id: string) {
  setState((s) => ({
    ...s,
    recebimentos: s.recebimentos.filter(
      (f) => !(f.id === id && f.status === "aberta" && f.itens.length === 0),
    ),
  }));
}

export const dataBr = (iso: string) => iso.split("-").reverse().join("/");
const fmtQ = (n: number) => (n ? n.toLocaleString("pt-BR") : "");
export const textoQtd = (q: Record<EmbalagemRecebida, number>) =>
  EMBALAGENS_RECEBIDAS.filter((e) => q[e])
    .map((e) => `${fmtQ(q[e])} ${e === "UN" ? "UND" : e}`)
    .join(" / ");

/** PDF no mesmo modelo da ficha de papel, com linha de assinatura. */
export function montarPdfRecebimento(f: FichaRecebimento) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(92, 26, 34);
  doc.rect(0, 0, w, 14, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("PRODUTOS PRIMAVERA — PRIMAVERA ESTOQUE", 10, 9);
  doc.setFont("helvetica", "normal");
  doc.text(f.numero, w - 10, 9, { align: "right" });
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("FICHA DE CONTAGEM DE MERCADORIAS RECEBIDAS", w / 2, 26, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(limpar(`Responsável: ${f.responsavel}`), 14, 36);
  doc.text(
    limpar(`Origem: ${f.origem.toUpperCase()} - Destino: ${f.destino.toUpperCase()}`),
    14,
    42,
  );
  doc.text(limpar(`Data: ${dataBr(f.data)}   ·   Turno: ${f.turno}`), 14, 48);
  autoTable(doc, {
    startY: 54,
    head: [
      ["Turno / Hora", "Código", "Produto", "Pallets", "Qtd Pct / Fardos / Und", "Total (UN)"],
    ],
    body: f.itens.map((i, k) => {
      const t = i.totalUN ?? totalItem(i).total;
      return [
        k === 0 ? `${f.turno} ${i.hora}` : i.hora,
        i.codigo,
        limpar(i.nome),
        i.pallets ? String(i.pallets) : "",
        textoQtd(i.qtd),
        t == null ? "-" : t.toLocaleString("pt-BR"),
      ];
    }),
    foot: [
      [
        "",
        "",
        `${f.itens.length} produto(s)`,
        String(palletsFicha(f)),
        "Total",
        f.itens
          .reduce((s, i) => s + (i.totalUN ?? totalItem(i).total ?? 0), 0)
          .toLocaleString("pt-BR"),
      ],
    ],
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [92, 26, 34] },
    footStyles: { fillColor: [235, 235, 235], textColor: 20 },
    columnStyles: { 3: { halign: "center" }, 5: { halign: "right" } },
  });
  let y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 80;
  if (f.observacao) {
    y += 8;
    doc.text(limpar(`Observação: ${f.observacao}`), 14, y, { maxWidth: w - 28 });
  }
  y += 24;
  doc.line(14, y, 90, y);
  doc.line(w - 90, y, w - 14, y);
  doc.setFontSize(8);
  doc.text("Recebido por (Estoque)", 14, y + 4);
  doc.text("Entregue por (Produção)", w - 90, y + 4);
  doc.setTextColor(110, 110, 110);
  doc.text(
    limpar(
      `Situação: ${f.status === "aberta" ? "em aberto" : f.status === "finalizada" ? "finalizada" : "lançada no Cronos"} · gerado em ${new Date().toLocaleString("pt-BR")}`,
    ),
    14,
    doc.internal.pageSize.getHeight() - 8,
  );
  return doc;
}

export function baixarPdfRecebimento(f: FichaRecebimento) {
  montarPdfRecebimento(f).save(`Ficha de recebimento ${f.numero}.pdf`);
}
