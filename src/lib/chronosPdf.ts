/* Leitura dos relatórios em PDF do Chronos e confronto entre eles (roda só no navegador). */
import type { Product, State } from "./store";

export type TipoRel = "inventario" | "abc" | "movimentacao";
export const tipoLabel: Record<TipoRel, string> = {
  inventario: "Inventário do Estoque",
  abc: "Curva ABC de Vendas",
  movimentacao: "Movimentação por Produto",
};

export type InvItem = {
  codigo: string;
  nome: string;
  unidade: string;
  categoria: string;
  saldo: number;
};
export type AbcItem = { codigo: string; nome: string; saldo: number; vendida: number; pct: number };
export type MovItem = {
  codigo: string;
  nome: string;
  inicial: number;
  entradas: number;
  saidas: number;
  final: number;
  registrado: number | null;
};

export type Relatorio =
  | { tipo: "inventario"; arquivo: string; itens: InvItem[]; linhasIgnoradas: number }
  | {
      tipo: "abc";
      arquivo: string;
      itens: AbcItem[];
      dias: number;
      periodo: string;
      linhasIgnoradas: number;
    }
  | {
      tipo: "movimentacao";
      arquivo: string;
      itens: MovItem[];
      dias: number;
      periodo: string;
      linhasIgnoradas: number;
    };

const qtd = (s: string | undefined) => Number((s ?? "0").replace(/\./g, "").replace(",", "."));

async function extractLines(file: File): Promise<string[]> {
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

function periodo(text: string) {
  const m = text.match(/entre\s+(\d{2})\/(\d{2})\/(\d{4})\s+e\s+(\d{2})\/(\d{2})\/(\d{4})/i);
  if (!m) return { dias: 30, periodo: "período não identificado (usando 30 dias)" };
  const [d1, m1, y1, d2, m2, y2] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const a = new Date(y1, m1 - 1, d1);
  const b = new Date(y2, m2 - 1, d2);
  const dias = Math.max(1, Math.round((b.getTime() - a.getTime()) / 864e5) + 1);
  return { dias, periodo: `${m[1]}/${m[2]}/${m[3]} a ${m[4]}/${m[5]}/${m[6]} (${dias} dias)` };
}

export async function lerPdfChronos(file: File): Promise<Relatorio> {
  const lines = await extractLines(file);
  const text = lines.join("\n");
  const norm = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (norm.includes("curva abc")) {
    const itens: AbcItem[] = [];
    let ign = 0;
    for (const l of lines) {
      const m = l.match(
        /^(\d+)\s+(\d+)\s+(.+?)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+([\d.]+,\d{2})\s+([\d.,]+)\s*%$/,
      );
      if (m)
        itens.push({
          codigo: m[2] ?? "",
          nome: (m[3] ?? "").replace(/\s+UN\s+.*$/, "").trim(),
          saldo: qtd(m[4]),
          vendida: qtd(m[5]),
          pct: qtd(m[7]),
        });
      else if (/^\d+\s+\d+\s/.test(l)) ign++;
    }
    return { tipo: "abc", arquivo: file.name, itens, ...periodo(text), linhasIgnoradas: ign };
  }

  if (norm.includes("movimentacao por produto")) {
    const itens: MovItem[] = [];
    let cur: MovItem | null = null;
    for (const l of lines) {
      const h = l.match(
        /^(\d+)\s+-\s+(.+?)\s+Prateleira:.*Saldo Inicial em [\d/]+\s+>>\s+(-?[\d.]+)/,
      );
      if (h) {
        const ini = qtd(h[3]);
        cur = {
          codigo: h[1] ?? "",
          nome: (h[2] ?? "").trim(),
          inicial: ini,
          entradas: 0,
          saidas: 0,
          final: ini,
          registrado: null,
        };
        itens.push(cur);
        continue;
      }
      const s = l.match(
        /Entrada Qtd:\s+(-?[\d.]+)\s+Sa[ií]da Qtd:\s+(-?[\d.]+)\s+Saldo Final >>\s+(-?[\d.]+)/,
      );
      if (s && cur) {
        cur.entradas = qtd(s[1]);
        cur.saidas = Math.abs(qtd(s[2]));
        cur.final = qtd(s[3]);
        continue;
      }
      const r = l.match(/Saldo Registrado >>\s+(-?[\d.]+)/);
      if (r && cur) cur.registrado = qtd(r[1]);
    }
    return {
      tipo: "movimentacao",
      arquivo: file.name,
      itens,
      ...periodo(text),
      linhasIgnoradas: 0,
    };
  }

  if (norm.includes("inventario")) {
    const itens: InvItem[] = [];
    let grupo = "";
    let ign = 0;
    for (const l of lines) {
      const g = l.match(/^(\d{2}\.\d{2}\s*-\s*.+?)(\s{3}|$)/);
      if (g && !/registros/.test(l)) {
        grupo = (g[1] ?? "").trim();
        continue;
      }
      const t = l.split(/\s{3,}/);
      if (/^\d+$/.test(t[0] ?? "") && t.length >= 4) {
        const last = t[t.length - 1] ?? "";
        if (/^-?[\d.]+$/.test(last)) {
          itens.push({
            codigo: t[0] ?? "",
            nome: t[1] ?? "",
            unidade: (t[2] ?? "UN").toUpperCase(),
            categoria: grupo,
            saldo: qtd(last),
          });
        } else ign++;
      }
    }
    return { tipo: "inventario", arquivo: file.name, itens, linhasIgnoradas: ign };
  }

  throw new Error(
    `"${file.name}" não parece ser Inventário, Curva ABC ou Movimentação do Chronos.`,
  );
}

/* ---------- Confronto ---------- */

export type Divergencia = {
  codigo: string;
  nome: string;
  tipo: string;
  a: number;
  b: number;
  dif: number;
};
export type Confronto = {
  produtos: Product[];
  divergencias: Divergencia[];
  semInventario: string[];
  avisos: string[];
};

export function confrontar(rels: Relatorio[], state: State): Confronto {
  const inv = rels.find((r) => r.tipo === "inventario") as
    Extract<Relatorio, { tipo: "inventario" }> | undefined;
  const abc = rels.find((r) => r.tipo === "abc") as Extract<Relatorio, { tipo: "abc" }> | undefined;
  const mov = rels.find((r) => r.tipo === "movimentacao") as
    Extract<Relatorio, { tipo: "movimentacao" }> | undefined;
  const avisos: string[] = [];
  const divergencias: Divergencia[] = [];
  const semInventario: string[] = [];

  const abcMap = new Map(abc?.itens.map((i) => [i.codigo, i]));
  const movMap = new Map(mov?.itens.map((i) => [i.codigo, i]));

  // Curva A/B/C pela participação acumulada
  const curva = new Map<string, "A" | "B" | "C">();
  if (abc) {
    let acc = 0;
    for (const i of [...abc.itens].sort((a, b) => b.pct - a.pct)) {
      acc += i.pct;
      curva.set(i.codigo, acc <= 80 ? "A" : acc <= 95 ? "B" : "C");
    }
  }

  // Base de saldo: inventário; se ausente, usa o estoque já existente no app
  const base = new Map<string, Product>();
  if (inv) {
    for (const i of inv.itens) {
      const prev = state.produtos[i.codigo];
      base.set(i.codigo, {
        codigo: i.codigo,
        nome: i.nome,
        unidade: i.unidade,
        categoria: i.categoria,
        saldo: i.saldo,
        minimo: prev?.minimo ?? null,
        consumo: prev?.consumo ?? null,
      });
    }
  } else {
    avisos.push(
      "Inventário não enviado: os saldos atuais do app serão mantidos; só o consumo e as divergências serão atualizados.",
    );
    for (const p of Object.values(state.produtos)) base.set(p.codigo, { ...p });
  }

  for (const p of base.values()) {
    const a = abcMap.get(p.codigo);
    const m = movMap.get(p.codigo);
    const motivos: string[] = [];
    if (a) {
      p.consumo = a.vendida / abc!.dias;
      if (a.saldo !== p.saldo) {
        divergencias.push({
          codigo: p.codigo,
          nome: p.nome,
          tipo: "Inventário × Curva ABC",
          a: p.saldo,
          b: a.saldo,
          dif: a.saldo - p.saldo,
        });
        motivos.push("saldo ≠ Curva ABC");
      }
    } else if (m) {
      p.consumo = m.saidas / mov!.dias;
    } else if (abc || mov) {
      p.consumo = 0;
    }
    if (m) {
      if (m.registrado != null && m.registrado !== m.final) {
        divergencias.push({
          codigo: p.codigo,
          nome: p.nome,
          tipo: "Movimentação: calculado × registrado",
          a: m.final,
          b: m.registrado,
          dif: m.registrado - m.final,
        });
        motivos.push(
          `movimentação não fecha (${m.registrado - m.final > 0 ? "+" : ""}${m.registrado - m.final})`,
        );
      }
      const reg = m.registrado ?? m.final;
      if (inv && reg !== p.saldo) {
        divergencias.push({
          codigo: p.codigo,
          nome: p.nome,
          tipo: "Inventário × Movimentação",
          a: p.saldo,
          b: reg,
          dif: reg - p.saldo,
        });
        motivos.push("saldo ≠ movimentação");
      }
    }
    p.curva = curva.get(p.codigo) ?? (abc ? "C" : (p.curva ?? null));
    p.divergencia = motivos.length ? motivos.join("; ") : null;
  }

  for (const r of [abc, mov])
    for (const i of r?.itens ?? [])
      if (!base.has(i.codigo) && !semInventario.includes(i.codigo)) semInventario.push(i.codigo);
  if (semInventario.length)
    avisos.push(
      `${semInventario.length} produto(s) aparecem nas vendas/movimentação mas não no inventário: ${semInventario.slice(0, 15).join(", ")}`,
    );

  return { produtos: [...base.values()], divergencias, semInventario, avisos };
}
