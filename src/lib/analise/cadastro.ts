/**
 * ============================================================================
 * Cadastro de referência: estoque mínimo e produtos novos
 * ----------------------------------------------------------------------------
 * Duas planilhas que você pode importar quando quiser (Excel ou CSV):
 *
 *   1) ESTOQUE MÍNIMO ATUALIZADO
 *      Colunas: Código | Estoque mínimo   (opcionais: Produto, Classe ABC)
 *      → muda o mínimo (e a classe, se vier) dos produtos que já existem.
 *      Códigos que não existirem entram como produto novo.
 *
 *   2) PRODUTOS NOVOS
 *      Colunas: Código | Produto   (opcionais: Unidade, Grupo, Classe ABC, Estoque mínimo)
 *      → inclui os produtos que ainda não estão no cadastro.
 *      Códigos que já existem: atualiza nome/unidade/grupo (e classe e mínimo, se vierem).
 *
 * Antes de gravar, o app mostra uma PRÉVIA (o que muda, o que entra, o que
 * foi recusado). Produtos em KG e de grupos de material são recusados.
 * Nada é apagado: produtos que não vieram na planilha continuam como estão.
 * ============================================================================
 */
import * as XLSX from "xlsx";
import { ehGrupoMaterial, ehKg } from "@/lib/elegivel";
import type { RefItem } from "./referencia";

export type TipoCadastro = "minimo" | "novos";

export type LinhaPlanilha = {
  linha: number;
  codigo: string;
  nome?: string | undefined;
  minimo?: number | null | undefined;
  classe?: "A" | "B" | "C" | undefined;
  unidade?: string | undefined;
  grupo?: string | undefined;
};

export type Mudanca =
  | {
      tipo: "altera";
      codigo: string;
      nome: string;
      campos: { campo: string; antes: string; depois: string }[];
      item: RefItem;
    }
  | { tipo: "novo"; codigo: string; nome: string; item: RefItem }
  | { tipo: "igual"; codigo: string; nome: string }
  | { tipo: "recusado"; codigo: string; nome: string; motivo: string; linha: number };

const chave = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const ALIAS = {
  codigo: [
    "codigo",
    "cod",
    "codproduto",
    "codigoproduto",
    "codprod",
    "sku",
    "produtocodigo",
    "referencia",
  ],
  nome: ["produto", "nomeproduto", "descricao", "nome", "descricaoproduto"],
  minimo: [
    "estoqueminimo",
    "minimo",
    "estmin",
    "coberturaminimadiasmin",
    "qtdminima",
    "minima",
    "min",
  ],
  classe: ["classe", "classeabc", "abc", "curva", "curvaabc"],
  unidade: ["un", "unidade", "und", "unidademedida", "um"],
  grupo: ["grupo", "categoria", "familia", "linha", "grupoproduto"],
};

const numero = (v: unknown): number | null => {
  if (v == null || String(v).trim() === "") return null;
  if (typeof v === "number") return v;
  const t = String(v).trim();
  // "1.234,5" ou "1234.5" ou "67,5"
  const n = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/** Lê a planilha e devolve as linhas com as colunas reconhecidas. */
export async function lerPlanilhaCadastro(
  file: File,
): Promise<{ linhas: LinhaPlanilha[]; colunas: string[] }> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0] ?? ""];
  if (!ws) throw new Error("A planilha está vazia.");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
  const hi = rows.slice(0, 20).findIndex((r) => r.some((c) => ALIAS.codigo.includes(chave(c))));
  if (hi < 0) throw new Error('Não encontrei a coluna "Código" nas primeiras linhas da planilha.');
  const head = rows[hi]!.map(chave);
  const col = (k: keyof typeof ALIAS) => head.findIndex((h) => ALIAS[k].includes(h));
  const c = {
    codigo: col("codigo"),
    nome: col("nome"),
    minimo: col("minimo"),
    classe: col("classe"),
    unidade: col("unidade"),
    grupo: col("grupo"),
  };
  const colunas = (Object.keys(c) as (keyof typeof c)[]).filter((k) => c[k] >= 0);
  const linhas: LinhaPlanilha[] = [];
  rows.slice(hi + 1).forEach((r, i) => {
    const codigo = String(r[c.codigo] ?? "")
      .trim()
      .replace(/\.0+$/, "");
    if (!codigo) return;
    const cl =
      c.classe >= 0
        ? String(r[c.classe] ?? "")
            .trim()
            .toUpperCase()
            .charAt(0)
        : "";
    linhas.push({
      linha: hi + i + 2,
      codigo,
      nome:
        c.nome >= 0
          ? String(r[c.nome] ?? "")
              .replace(/\s+/g, " ")
              .trim() || undefined
          : undefined,
      minimo: c.minimo >= 0 ? numero(r[c.minimo]) : undefined,
      classe: cl === "A" || cl === "B" || cl === "C" ? cl : undefined,
      unidade:
        c.unidade >= 0
          ? String(r[c.unidade] ?? "")
              .trim()
              .toUpperCase() || undefined
          : undefined,
      grupo: c.grupo >= 0 ? String(r[c.grupo] ?? "").trim() || undefined : undefined,
    });
  });
  return { linhas, colunas };
}

const fmtMin = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pt-BR"));

/** Compara a planilha com o cadastro atual e diz o que vai mudar (não grava nada). */
export function previa(
  atual: RefItem[],
  linhas: LinhaPlanilha[],
  tipo: TipoCadastro,
  arquivo: string,
): Mudanca[] {
  const mapa = new Map(atual.map((r) => [r.codigo, r]));
  const vistos = new Set<string>();
  const hoje = new Date().toLocaleDateString("pt-BR");
  const origem = `${tipo === "minimo" ? "Planilha de mínimos" : "Planilha de produtos novos"}: ${arquivo} (${hoje})`;
  const out: Mudanca[] = [];

  for (const l of linhas) {
    const atualItem = mapa.get(l.codigo);
    const nome = l.nome ?? atualItem?.nome ?? "";
    const recusa = (motivo: string) =>
      out.push({ tipo: "recusado", codigo: l.codigo, nome, motivo, linha: l.linha });
    if (vistos.has(l.codigo)) {
      recusa("Código repetido na planilha (vale a primeira linha).");
      continue;
    }
    vistos.add(l.codigo);
    if (ehKg(l.unidade ?? atualItem?.unidade)) {
      recusa("Unidade KG: fica fora de todas as análises.");
      continue;
    }
    if (ehGrupoMaterial(l.grupo ?? atualItem?.grupo)) {
      recusa("Grupo de material (embalagem, matéria-prima ou imobilizado).");
      continue;
    }
    if (l.minimo != null && (Number.isNaN(l.minimo) || l.minimo < 0)) {
      recusa("Estoque mínimo inválido (precisa ser número maior ou igual a zero).");
      continue;
    }
    if (tipo === "minimo" && l.minimo === undefined) {
      recusa('A planilha não tem a coluna "Estoque mínimo".');
      continue;
    }
    if (tipo === "minimo" && l.minimo === null) {
      recusa("Estoque mínimo em branco.");
      continue;
    }

    if (!atualItem) {
      if (!nome) {
        recusa("Produto novo sem nome (inclua a coluna Produto).");
        continue;
      }
      out.push({
        tipo: "novo",
        codigo: l.codigo,
        nome,
        item: {
          codigo: l.codigo,
          nome,
          classe: l.classe ?? "C",
          minimo: l.minimo ?? null,
          unidade: l.unidade,
          grupo: l.grupo,
          origem,
          atualizadoEm: hoje,
        },
      });
      continue;
    }

    const novo: RefItem = { ...atualItem };
    const campos: { campo: string; antes: string; depois: string }[] = [];
    const troca = <K extends keyof RefItem>(
      campo: K,
      rotulo: string,
      valor: RefItem[K] | undefined,
      mostrar: (v: RefItem[K]) => string,
    ) => {
      if (valor === undefined || valor === atualItem[campo]) return;
      campos.push({ campo: rotulo, antes: mostrar(atualItem[campo]), depois: mostrar(valor) });
      novo[campo] = valor;
    };
    troca("minimo", "Estoque mínimo", l.minimo === undefined ? undefined : l.minimo, (v) =>
      fmtMin(v as number | null),
    );
    troca("classe", "Classe ABC", l.classe, (v) => String(v ?? "—"));
    if (tipo === "novos") {
      troca("nome", "Nome", l.nome, (v) => String(v ?? "—"));
      troca("unidade", "Unidade", l.unidade, (v) => String(v ?? "—"));
      troca("grupo", "Grupo", l.grupo, (v) => String(v ?? "—"));
    }
    if (campos.length)
      out.push({
        tipo: "altera",
        codigo: l.codigo,
        nome: novo.nome,
        campos,
        item: { ...novo, origem, atualizadoEm: hoje },
      });
    else out.push({ tipo: "igual", codigo: l.codigo, nome: atualItem.nome });
  }
  return out;
}

/** Aplica as mudanças aprovadas ao cadastro (nunca apaga produtos). */
export function aplicar(atual: RefItem[], mudancas: Mudanca[]): RefItem[] {
  const mapa = new Map(atual.map((r) => [r.codigo, r]));
  for (const m of mudancas)
    if (m.tipo === "altera" || m.tipo === "novo") mapa.set(m.codigo, m.item);
  return [...mapa.values()].sort(
    (a, b) => a.classe.localeCompare(b.classe) || a.nome.localeCompare(b.nome),
  );
}

/** Baixa um modelo de planilha pronto para preencher. */
export function baixarModelo(tipo: TipoCadastro) {
  const linhas =
    tipo === "minimo"
      ? [
          ["Código", "Produto", "Classe ABC", "Estoque mínimo"],
          ["87", "ACAFRAO PRIMAVERA 10G", "A", 26421],
          ["31", "ALECRIM PRIMAVERA 05G", "A", 5819],
        ]
      : [
          ["Código", "Produto", "Unidade", "Grupo", "Classe ABC", "Estoque mínimo"],
          ["9001", "NOME DO PRODUTO NOVO 20G", "UN", "01.02 - CONDIMENTOS", "C", 100],
        ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(linhas);
  ws["!cols"] = linhas[0]!.map((_, i) => ({ wch: i === 1 ? 40 : 16 }));
  XLSX.utils.book_append_sheet(wb, ws, tipo === "minimo" ? "Estoque minimo" : "Produtos novos");
  XLSX.writeFile(
    wb,
    tipo === "minimo" ? "modelo-estoque-minimo.xlsx" : "modelo-produtos-novos.xlsx",
  );
}

/** Exporta o cadastro atual inteiro (para conferir ou editar e reimportar). */
export function exportarCadastro(itens: RefItem[]) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(
    itens.map((r) => ({
      Código: r.codigo,
      Produto: r.nome,
      Unidade: r.unidade ?? "",
      Grupo: r.grupo ?? "",
      "Classe ABC": r.classe,
      "Estoque mínimo": r.minimo ?? "",
      Origem: r.origem ?? "",
      "Atualizado em": r.atualizadoEm ?? "",
    })),
  );
  ws["!cols"] = [
    { wch: 8 },
    { wch: 42 },
    { wch: 8 },
    { wch: 24 },
    { wch: 10 },
    { wch: 14 },
    { wch: 50 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, "Cadastro");
  XLSX.writeFile(wb, `cadastro-minimo-abc-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
