/**
 * ============================================================================
 * Leitura dos documentos da Análise Diária
 * ----------------------------------------------------------------------------
 * Aceita, um de cada vez ou vários de uma vez:
 *   • PDF ou TXT do Cronos: Inventário do Estoque, Curva ABC de Vendas,
 *     Movimentação por Produto (o tipo é reconhecido pelo conteúdo)
 *   • Excel / CSV: contagem física, tabela de estoque mínimo/ABC
 *     ou um inventário em planilha
 *   • XML: NF-e (nota fiscal) e MDF-e (manifesto)
 *
 * Nada é bloqueado por período: relatórios de 30 dias, mais ou menos dias,
 * são todos aceitos. Cada um usa o PRÓPRIO período nos cálculos e o app
 * avisa quando os períodos forem diferentes.
 * ============================================================================
 */
import * as XLSX from "xlsx";
import type { RefItem } from "./referencia";

/* ------------------------------ Tipos ------------------------------ */

export type Periodo = { inicio: string; fim: string; dias: number; texto: string };

export type TipoMov =
  | "venda"
  | "devolucao"
  | "saida"
  | "prevenda"
  | "transf_entrada"
  | "transf_saida"
  | "ajuste"
  | "entrada"
  | "outro";
export const tipoMovLabel: Record<TipoMov, string> = {
  venda: "NF Venda",
  devolucao: "Devolução de venda",
  saida: "NF Saída",
  prevenda: "Pré-venda",
  transf_entrada: "Transferência (entrada)",
  transf_saida: "Transferência (saída)",
  ajuste: "Ajuste de estoque",
  entrada: "Entrada",
  outro: "Outro",
};

export type Mov = {
  data: string;
  hora: string;
  origem: string;
  tipo: TipoMov;
  tipoTexto: string;
  status: string;
  numero: string;
  qtd: number;
  un: string;
  saldo: number;
};
export type InvItem = {
  filial: string;
  codigo: string;
  nome: string;
  unidade: string;
  grupo: string;
  saldo: number;
};
export type AbcItem = {
  filial: string;
  ordem: number;
  codigo: string;
  nome: string;
  unidade: string;
  saldo: number | null;
  vendida: number;
  valor: number;
  pct: number;
};
export type MovItem = {
  filial: string;
  codigo: string;
  nome: string;
  unidade: string;
  inicial: number;
  entradas: number;
  saidas: number;
  final: number;
  movs: Mov[];
};
export type NfeItem = { codigo: string; nome: string; qtd: number; unidade: string };

type Base = {
  id: string;
  arquivo: string;
  emissao: string | null;
  filial: string | null;
  filiais?: string[];
  avisos: string[];
};

export type Documento =
  | (Base & { tipo: "inventario"; posicao: string | null; itens: InvItem[] })
  | (Base & { tipo: "abc"; periodo: Periodo | null; itens: AbcItem[] })
  | (Base & { tipo: "movimentacao"; periodo: Periodo | null; itens: MovItem[] })
  | (Base & {
      tipo: "nfe";
      numero: string;
      serie: string;
      chave: string;
      operacao: "entrada" | "saida";
      emitente: string;
      destinatario: string;
      itens: NfeItem[];
    })
  | (Base & {
      tipo: "mdfe";
      numero: string;
      chave: string;
      nfes: string[];
      ufIni: string;
      ufFim: string;
    })
  | (Base & { tipo: "contagem"; itens: { codigo: string; qtd: number }[] })
  | (Base & { tipo: "referencia"; itens: RefItem[] });

export type TipoDoc = Documento["tipo"];
export const tipoDocLabel: Record<TipoDoc, string> = {
  inventario: "Inventário do Estoque",
  abc: "Curva ABC de Vendas",
  movimentacao: "Movimentação por Produto",
  nfe: "NF-e (XML)",
  mdfe: "MDF-e (XML)",
  contagem: "Contagem física (planilha)",
  referencia: "Tabela de estoque mínimo / ABC (planilha)",
};

/* ------------------------------ Ajudantes ------------------------------ */

/** "9.434" → 9434 ; "67,5" → 67.5 ; "-16" → -16 */
export const num = (s: string | undefined | null) => {
  const t = String(s ?? "").trim();
  if (!t) return 0;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const sp = (l: string) => l.replace(/\s+/g, " ").trim();
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const uidDoc = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function dataBR(s: string) {
  const [d, m, y] = s.split("/").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

function lerPeriodo(texto: string): Periodo | null {
  const m = texto.match(/entre\s+(\d{2}\/\d{2}\/\d{4})\s+e\s+(\d{2}\/\d{2}\/\d{4})/i);
  if (!m) return null;
  const dias = Math.max(
    1,
    Math.round((dataBR(m[2]!).getTime() - dataBR(m[1]!).getTime()) / 864e5) + 1,
  );
  return { inicio: m[1]!, fim: m[2]!, dias, texto: `${m[1]} a ${m[2]} (${dias} dias)` };
}
function lerEmissao(texto: string) {
  const m = texto.match(
    /Emiss[aã]o\s*:[\s\S]{0,60}?(\d{2}\/\d{2}\/\d{4}(?:\s+\d{2}:\d{2}(?::\d{2})?)?)/i,
  );
  return m ? m[1]!.replace(/\s+/, " ") : null;
}
function lerFilial(texto: string) {
  const m = texto.match(
    /PRODUTOS PRIMAVERA\s*-\s*([A-Z]{2}\s*\/\s*[A-ZÇÃÁÉÍÓÚ ]+?)(?=\s{2,}|\s+Todos|\s+Vendas|\s+Posi|\s+Dt\.|\n|$)/,
  );
  return m ? `PRODUTOS PRIMAVERA - ${sp(m[1]!)}` : null;
}

/* ------------------------------ Cronos (texto) ------------------------------ */

/**
 * Lê as linhas de texto de um relatório do Cronos (vindas do PDF ou do TXT)
 * e devolve o documento reconhecido.
 */
export function lerLinhasCronos(linhas0: string[], arquivo: string): Documento {
  // Alguns relatórios trazem mais de uma filial (ex.: RN / VENDA e PE / VENDA).
  // Cada linha recebe a filial do cabeçalho mais recente.
  const filiais: string[] = [];
  let atual = "";
  const filialDe: string[] = linhas0.map((l) => {
    const f = l.match(
      /PRODUTOS PRIMAVERA\s*-\s*([A-Z]{2}\s*\/\s*[A-ZÇÃÁÉÍÓÚ]+(?: [A-ZÇÃÁÉÍÓÚ]+)?)/,
    );
    if (f) {
      atual = `PRODUTOS PRIMAVERA - ${sp(f[1]!)}`;
      if (!filiais.includes(atual)) filiais.push(atual);
    }
    return atual;
  });
  const linhas = linhas0;
  const texto = linhas.join("\n");
  const n = semAcento(texto.slice(0, 3000));
  const base = {
    id: uidDoc(),
    arquivo,
    emissao: lerEmissao(texto),
    filial: filiais[0] ?? lerFilial(texto),
    filiais,
    avisos: [] as string[],
  };
  if (filiais.length > 1)
    base.avisos.push(`O relatório contém ${filiais.length} filiais: ${filiais.join(" / ")}.`);

  if (n.includes("curva abc")) {
    const itens: AbcItem[] = [];
    for (const [k, l0] of linhas.entries()) {
      const l = sp(l0);
      // Colunas vazias somem do texto do PDF, por isso lemos de trás para frente:
      // ... [saldo] [qtd vendida] valor(0,00) pct%
      const m = l.match(/^(\d+) (\d+) (.+?)((?: -?[\d.]+){0,2}) (-?[\d.]+,\d{2}) (-?[\d.,]+) ?%$/);
      if (!m) continue;
      const nums = m[4]!.trim() ? m[4]!.trim().split(" ").map(num) : [];
      const valor = num(m[5]);
      // Só um número: se houve venda (valor ≠ 0) ele é a qtd vendida; senão é o saldo
      const saldo =
        nums.length === 2 ? nums[0]! : nums.length === 1 && valor === 0 ? nums[0]! : null;
      const vendida =
        nums.length === 2 ? nums[1]! : nums.length === 1 && valor !== 0 ? nums[0]! : 0;
      let nome = m[3]!;
      let unidade = "UN";
      const u = nome.match(/^(.*?)\s*\b(UN|KG|CX|PCT|PC|FD|DP|LT|L|ML|GL|SC)\b\s*(.*)$/);
      if (u) {
        nome = u[1]!.trim();
        unidade = u[2]!;
      }
      itens.push({
        filial: filialDe[k]!,
        ordem: Number(m[1]),
        codigo: m[2]!,
        nome,
        unidade,
        saldo,
        vendida,
        valor,
        pct: num(m[6]),
      });
    }
    if (!itens.length) base.avisos.push("Nenhum produto reconhecido na Curva ABC.");
    return { ...base, tipo: "abc", periodo: lerPeriodo(texto), itens };
  }

  if (n.includes("movimentacao por produto")) {
    const itens: MovItem[] = [];
    let cur: MovItem | null = null;
    for (const [k, l0] of linhas.entries()) {
      const l = sp(l0);
      // Cabeçalho do produto: "1 - NOME 9.509 Prateleira: Saldo Inicial em 30/10/2026 >>" (ou o saldo depois do >>)
      const h = l.match(
        /^(\d+) - (.+?) Prateleira:.*?Saldo Inicial em [\d/]+(?: [\d:]+)? ?>> ?(-?[\d.,]+)?$/,
      );
      if (h) {
        let nome = h[2]!;
        let ini = h[3] != null ? num(h[3]) : null;
        if (ini == null) {
          const t = nome.match(/^(.*) (-?[\d.,]+)$/);
          if (t) {
            nome = t[1]!;
            ini = num(t[2]);
          }
        }
        cur = {
          filial: filialDe[k]!,
          codigo: h[1]!,
          nome: nome.trim(),
          unidade: "",
          inicial: ini ?? 0,
          entradas: 0,
          saidas: 0,
          final: ini ?? 0,
          movs: [],
        };
        itens.push(cur);
        continue;
      }
      const r = l.match(
        /Entrada Qtd: ?(-?[\d.,]+) Sa[ií]da Qtd: ?(-?[\d.,]+) Saldo Final ?>> ?(-?[\d.,]+)/,
      );
      if (r && cur) {
        cur.entradas = num(r[1]);
        cur.saidas = Math.abs(num(r[2]));
        cur.final = num(r[3]);
        continue;
      }
      const m = l.match(
        /^(\d{2}\/\d{2}\/\d{4}) (\d{2}:\d{2}:\d{2}) (.*) (-?[\d.,]+) ([A-Z]{1,4}) R\$ ?([\d.,]+) (-?[\d.,]+)$/,
      );
      if (m && cur) {
        let meio = m[3]!;
        let qtdTxt = m[4]!;
        // Quantidade em branco (ex.: pré-venda sem qtd): o "número" do pedido veio no lugar da quantidade
        if (/^\d{9,}$/.test(qtdTxt)) {
          meio = `${meio} ${qtdTxt}`;
          qtdTxt = "0";
        }
        const numero = (meio.match(/(\S+)$/)?.[1] ?? "").trim();
        const mm = semAcento(meio);
        const tipo: TipoMov =
          mm.includes("dev.venda") || mm.includes("devol")
            ? "devolucao"
            : mm.includes("pre-venda") || mm.includes("pre venda")
              ? "prevenda"
              : mm.includes("transf. entrada") || mm.includes("transf entrada")
                ? "transf_entrada"
                : mm.includes("transf")
                  ? "transf_saida"
                  : mm.includes("ajuste")
                    ? "ajuste"
                    : mm.includes("nf venda")
                      ? "venda"
                      : mm.includes("nf saida") || mm.includes("saida")
                        ? "saida"
                        : mm.includes("entrada")
                          ? "entrada"
                          : "outro";
        const status = /quitado/i.test(meio)
          ? "Quitado"
          : /a receber/i.test(meio)
            ? "A Receber"
            : /pendente/i.test(meio)
              ? "Pendente"
              : /normal/i.test(meio)
                ? "Normal"
                : "";
        const tipoTexto = (
          meio.match(
            /(NF ?Venda|NF ?Sa[ií]da|NF ?Dev\.Venda|Pr[ée]-Venda|Transf\. ?(?:Entrada|Sa[ií]da)|Ajuste ?Estoque)/i,
          )?.[1] ?? tipoMovLabel[tipo]
        ).replace(/NF(\S)/, "NF $1");
        const origem = meio
          .split(/NF ?Venda|NF ?Sa[ií]da|NF ?Dev|Pr[ée]-Venda|Transf\.|Ajuste ?Estoque/i)[0]!
          .trim();
        cur.movs.push({
          data: m[1]!,
          hora: m[2]!,
          origem,
          tipo,
          tipoTexto,
          status,
          numero,
          qtd: num(qtdTxt),
          un: m[5]!,
          saldo: num(m[7]),
        });
        if (!cur.unidade) cur.unidade = m[5]!;
      }
    }
    for (const i of itens) if (!i.unidade) i.unidade = "UN";
    if (!itens.length) base.avisos.push("Nenhum produto reconhecido na Movimentação.");
    return { ...base, tipo: "movimentacao", periodo: lerPeriodo(texto), itens };
  }

  // "Inventário do Estoque - Geral" soma TODAS as filiais e traz outras colunas
  // (preço, saldo financeiro, peso). Não serve como saldo da filial: é lido em
  // Produtos e mínimos → "Preços e catálogo", para preço e lista de ativos.
  if (/inventario do estoque\s*-\s*geral/.test(n))
    throw new Error(
      `"${arquivo}" é o Inventário do Estoque – GERAL (soma de todas as filiais). Para o saldo use o "Inventário do Estoque" da filial. O Geral é lido em Produtos e mínimos → "4. Preços e catálogo".`,
    );

  if (n.includes("inventario")) {
    const itens: InvItem[] = [];
    let grupo = "";
    for (const [k, l] of linhas.entries()) {
      const g = l.trim().match(/^(\d{2}\.\d{2}\s*-\s*[^\d].*?)(\s{3,}.*)?$/);
      if (g && !/registros/.test(l)) {
        grupo = sp(g[1]!);
        continue;
      }
      const t = l.trim().split(/\s{2,}/);
      if (/^\d+$/.test(t[0] ?? "") && t.length >= 4) {
        // Dois modelos do Cronos: "... Tabela · Saldo Físico" (antigo) e
        // "... Tabela · Saldo Físico · Saldo Financeiro" (desde 09/12/2026).
        // O Saldo Físico é o último número inteiro; o Financeiro tem vírgula (R$).
        const ult = t[t.length - 1] ?? "";
        const penult = t[t.length - 2] ?? "";
        const inteiro = /^-?[\d.]+$/;
        const comFinanceiro = /^-?[\d.]*,\d{2}$/.test(ult) && inteiro.test(penult);
        const saldoTxt = inteiro.test(ult) ? ult : comFinanceiro ? penult : null;
        if (saldoTxt != null)
          itens.push({
            filial: filialDe[k]!,
            codigo: t[0]!,
            nome: sp(t[1] ?? ""),
            unidade: (t[2] ?? "UN").toUpperCase(),
            grupo,
            saldo: num(saldoTxt),
          });
      }
    }
    const pos = texto.match(/Posi[cç][aã]o at[eé]\s+(\d{2}\/\d{2}\/\d{4})/i)?.[1] ?? null;
    if (!itens.length) base.avisos.push("Nenhum produto reconhecido no Inventário.");
    return { ...base, tipo: "inventario", posicao: pos, itens };
  }

  throw new Error(`"${arquivo}" não parece ser Inventário, Curva ABC ou Movimentação do Cronos.`);
}

/** Extrai as linhas de texto de um PDF (no navegador), agrupando por altura na página. */
export async function linhasPdf(file: File): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const items = (content.items as { str?: string; transform?: number[] }[])
      .filter((it) => it.str && it.str.trim())
      .map((it) => ({
        s: (it.str ?? "").trim(),
        x: it.transform?.[4] ?? 0,
        y: it.transform?.[5] ?? 0,
      }));
    items.sort((a, b) => (Math.abs(b.y - a.y) > 3 ? b.y - a.y : a.x - b.x));
    let cur: string[] = [];
    let y: number | null = null;
    for (const it of items) {
      if (y === null || Math.abs(it.y - y) > 3) {
        if (cur.length) out.push(cur.join("   "));
        cur = [it.s];
        y = it.y;
      } else cur.push(it.s);
    }
    if (cur.length) out.push(cur.join("   "));
  }
  return out;
}

/* ------------------------------ XML (NF-e / MDF-e) ------------------------------ */

const tag = (el: Element | Document | null | undefined, nome: string) =>
  el?.getElementsByTagName(nome)[0]?.textContent?.trim() ?? "";

/** Lê XML de NF-e ou MDF-e. */
export function lerXml(xml: string, arquivo: string): Documento {
  const d = new DOMParser().parseFromString(xml, "application/xml");
  if (d.getElementsByTagName("parsererror").length) throw new Error(`"${arquivo}": XML inválido.`);
  const base = { id: uidDoc(), arquivo, filial: null, avisos: [] as string[] };

  const infNFe = d.getElementsByTagName("infNFe")[0];
  const infMDFe = d.getElementsByTagName("infMDFe")[0];
  if (infMDFe) {
    const ide = infMDFe.getElementsByTagName("ide")[0];
    const nfes = [...d.getElementsByTagName("chNFe")]
      .map((e) => e.textContent?.trim() ?? "")
      .filter(Boolean);
    return {
      ...base,
      tipo: "mdfe",
      emissao: fmtXmlData(tag(ide, "dhEmi")),
      numero: tag(ide, "nMDF"),
      chave: (infMDFe.getAttribute("Id") ?? "").replace(/^MDFe/, ""),
      nfes,
      ufIni: tag(ide, "UFIni"),
      ufFim: tag(ide, "UFFim"),
    };
  }
  if (infNFe) {
    const ide = infNFe.getElementsByTagName("ide")[0];
    const itens: NfeItem[] = [...infNFe.getElementsByTagName("det")].map((det) => {
      const prod = det.getElementsByTagName("prod")[0];
      return {
        codigo: tag(prod, "cProd").replace(/^0+(?=\d)/, ""),
        nome: tag(prod, "xProd"),
        qtd: Number(tag(prod, "qCom")) || 0,
        unidade: tag(prod, "uCom").toUpperCase(),
      };
    });
    return {
      ...base,
      tipo: "nfe",
      emissao: fmtXmlData(tag(ide, "dhEmi") || tag(ide, "dEmi")),
      numero: String(Number(tag(ide, "nNF")) || tag(ide, "nNF")),
      serie: tag(ide, "serie"),
      chave: (infNFe.getAttribute("Id") ?? "").replace(/^NFe/, ""),
      operacao: tag(ide, "tpNF") === "0" ? "entrada" : "saida",
      emitente: tag(infNFe.getElementsByTagName("emit")[0], "xNome"),
      destinatario: tag(infNFe.getElementsByTagName("dest")[0], "xNome"),
      itens,
    };
  }
  if (d.getElementsByTagName("infCte").length)
    throw new Error(`"${arquivo}" é um CT-e. Conhecimento de transporte não entra nesta análise.`);
  throw new Error(`"${arquivo}": XML não reconhecido (esperado NF-e ou MDF-e).`);
}
function fmtXmlData(s: string) {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/);
  return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? " " + m[4] : ""}` : s || null;
}
/** Número da NF dentro da chave de 44 dígitos (posições 26 a 34). */
export const nfDaChave = (chave: string) => String(Number(chave.slice(25, 34)) || "");

/* ------------------------------ Planilhas ------------------------------ */

const chave = (s: unknown) => semAcento(String(s ?? "")).replace(/[^a-z0-9]/g, "");
const ALIAS = {
  codigo: ["codigo", "cod", "codproduto", "codigoproduto", "codprod", "sku", "produtocodigo"],
  nome: ["produto", "nomeproduto", "descricao", "nome", "descricaoproduto"],
  contagem: [
    "contagem",
    "contagemfisica",
    "fisico",
    "estoquefisico",
    "qtdcontada",
    "quantidadecontada",
    "contado",
    "qtdfisica",
  ],
  minimo: ["estoqueminimo", "minimo", "estmin", "coberturaminimadiasmin"],
  classe: ["classe", "classeabc", "abc", "curva", "curvaabc"],
  saldo: ["saldo", "saldofisico", "estoqueatual", "saldoatual", "estoque", "quantidade", "qtd"],
  unidade: ["un", "unidade", "und"],
};

/** Lê Excel/CSV e decide se é contagem física, tabela de referência ou inventário. */
export async function lerPlanilha(file: File): Promise<Documento> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0] ?? ""];
  if (!ws) throw new Error(`"${file.name}": nenhuma planilha encontrada.`);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
  // Procura a linha de cabeçalho (a que tem uma coluna de código)
  const hi = rows.slice(0, 20).findIndex((r) => r.some((c) => ALIAS.codigo.includes(chave(c))));
  if (hi < 0) throw new Error(`"${file.name}": não encontrei a coluna de código do produto.`);
  const head = rows[hi]!.map(chave);
  const col = (k: keyof typeof ALIAS) => head.findIndex((h) => ALIAS[k].includes(h));
  const c = {
    codigo: col("codigo"),
    nome: col("nome"),
    contagem: col("contagem"),
    minimo: col("minimo"),
    classe: col("classe"),
    saldo: col("saldo"),
    unidade: col("unidade"),
  };
  const dados = rows.slice(hi + 1).filter((r) => String(r[c.codigo] ?? "").trim());
  const val = (v: unknown) => (typeof v === "number" ? v : num(String(v)));
  const base = {
    id: uidDoc(),
    arquivo: file.name,
    emissao: null,
    filial: null,
    avisos: [] as string[],
  };

  if (c.contagem >= 0) {
    return {
      ...base,
      tipo: "contagem",
      itens: dados
        .filter((r) => String(r[c.contagem]).trim() !== "")
        .map((r) => ({ codigo: String(r[c.codigo]).trim(), qtd: val(r[c.contagem]) })),
    };
  }
  if (c.minimo >= 0) {
    return {
      ...base,
      tipo: "referencia",
      itens: dados.map((r) => ({
        codigo: String(r[c.codigo]).trim(),
        nome: c.nome >= 0 ? sp(String(r[c.nome])) : "",
        classe: (String(c.classe >= 0 ? r[c.classe] : "C")
          .trim()
          .toUpperCase()
          .charAt(0) || "C") as "A" | "B" | "C",
        minimo: val(r[c.minimo]),
      })),
    };
  }
  if (c.saldo >= 0) {
    return {
      ...base,
      tipo: "inventario",
      posicao: null,
      itens: dados.map((r) => ({
        filial: "",
        codigo: String(r[c.codigo]).trim(),
        nome: c.nome >= 0 ? sp(String(r[c.nome])) : "",
        unidade: c.unidade >= 0 ? String(r[c.unidade]).trim().toUpperCase() || "UN" : "UN",
        grupo: "",
        saldo: val(r[c.saldo]),
      })),
    };
  }
  throw new Error(
    `"${file.name}": a planilha precisa ter coluna de contagem, de estoque mínimo ou de saldo.`,
  );
}

/* ------------------------------ Entrada única ------------------------------ */

/** Lê qualquer arquivo aceito e devolve o documento. */
export async function lerArquivo(file: File): Promise<Documento> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return lerLinhasCronos(await linhasPdf(file), file.name);
  if (ext === "txt") return lerLinhasCronos((await file.text()).split(/\r?\n/), file.name);
  if (ext === "xml") return lerXml(await file.text(), file.name);
  if (["xlsx", "xls", "csv", "ods"].includes(ext)) return lerPlanilha(file);
  throw new Error(`"${file.name}": formato não aceito. Use PDF, TXT, Excel, CSV ou XML.`);
}
