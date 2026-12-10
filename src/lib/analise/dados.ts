/**
 * ============================================================================
 * Dados da Análise Diária (guardados neste computador)
 * ----------------------------------------------------------------------------
 * Separado do store principal porque os relatórios do Cronos são grandes
 * (a Movimentação tem milhares de linhas) e não mudam a cada clique.
 *   - documentos: relatórios carregados (já lidos e organizados)
 *   - contagens:  contagem física digitada por código de produto
 *   - referencia: Tabela de Referência (padrão do prompt ou planilha nova)
 * ============================================================================
 */
import { useSyncExternalStore } from "react";
import type { Documento } from "./leitura";
import { REFERENCIA_PADRAO, type RefItem } from "./referencia";
import { definirReferencia } from "@/lib/minimos";
import { configPadrao, type Analise, type Config } from "./motor";
import { guardar, resumir, type ResumoDia } from "./historico";
import { aplicar, previa, type Mudanca, type TipoCadastro } from "./cadastro";

export type DadosAnalise = {
  documentos: Documento[];
  contagens: Record<string, number>;
  dataContagem: string | null;
  referencia: RefItem[];
  referenciaFonte: string; // "padrão" ou nome da planilha importada
  config: Config;
  historico: ResumoDia[]; // uma análise resumida por data (até 90)
  /** Registro de cada atualização do cadastro de mínimos / produtos novos */
  referenciaLog: {
    data: string;
    arquivo: string;
    tipo: string;
    alterados: number;
    novos: number;
    recusados: number;
  }[];
};

const KEY = "primavera-analise-v1";
const padrao: DadosAnalise = {
  documentos: [],
  contagens: {},
  dataContagem: null,
  referencia: REFERENCIA_PADRAO,
  referenciaFonte: "padrão (prompt, 23/10/2026)",
  config: configPadrao,
  historico: [],
  referenciaLog: [],
};

let dados: DadosAnalise = padrao;
let carregado = false;
const ouvintes = new Set<() => void>();

function carregar() {
  if (carregado || typeof window === "undefined") return;
  carregado = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      dados = {
        ...padrao,
        ...p,
        config: {
          ...configPadrao,
          ...p.config,
          cobertura: { ...configPadrao.cobertura, ...p.config?.cobertura },
        },
      };
    }
  } catch {
    /* dados ilegíveis: começa vazio */
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Altera os dados. A gravação no navegador espera 300 ms (digitação fica leve). */
export function alterarAnalise(fn: (d: DadosAnalise) => DadosAnalise) {
  carregar();
  dados = fn(dados);
  definirReferencia(dados.referencia); // mínimos valem na hora no app inteiro
  ouvintes.forEach((l) => l());
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(dados));
    } catch {
      alert("Armazenamento do navegador cheio: remova documentos antigos da análise.");
    }
  }, 300);
}

export function useAnaliseDados() {
  return useSyncExternalStore(
    (l) => {
      ouvintes.add(l);
      return () => ouvintes.delete(l);
    },
    () => {
      carregar();
      return dados;
    },
    () => padrao,
  );
}

/** Acrescenta documentos lidos. Contagem e tabela de referência têm tratamento próprio. */
export function adicionarDocumentos(docs: Documento[]) {
  alterarAnalise((d) => {
    let novo = { ...d, documentos: [...d.documentos] };
    for (const doc of docs) {
      if (doc.tipo === "contagem") {
        const c = { ...novo.contagens };
        for (const i of doc.itens) c[i.codigo] = i.qtd;
        novo = { ...novo, contagens: c, dataContagem: new Date().toLocaleDateString("pt-BR") };
      } else if (doc.tipo === "referencia") {
        // Planilha de mínimos enviada junto com os relatórios: ATUALIZA (não substitui) o cadastro
        const muds = previa(
          novo.referencia,
          doc.itens.map((i, k) => ({
            linha: k + 2,
            codigo: i.codigo,
            nome: i.nome || undefined,
            minimo: i.minimo,
            classe: i.classe,
          })),
          "minimo",
          doc.arquivo,
        );
        novo = registrarCadastro(novo, muds, doc.arquivo, "minimo");
      } else {
        novo.documentos.push(doc);
      }
    }
    return novo;
  });
}

export const removerDocumento = (id: string) =>
  alterarAnalise((d) => ({ ...d, documentos: d.documentos.filter((x) => x.id !== id) }));
export const limparDocumentos = () => alterarAnalise((d) => ({ ...d, documentos: [] }));

export function definirContagem(codigo: string, qtd: number | null) {
  alterarAnalise((d) => {
    const c = { ...d.contagens };
    if (qtd == null) delete c[codigo];
    else c[codigo] = qtd;
    return { ...d, contagens: c, dataContagem: new Date().toLocaleDateString("pt-BR") };
  });
}
export const limparContagens = () =>
  alterarAnalise((d) => ({ ...d, contagens: {}, dataContagem: null }));
export const restaurarReferencia = () =>
  alterarAnalise((d) => ({
    ...d,
    referencia: REFERENCIA_PADRAO,
    referenciaFonte: padrao.referenciaFonte,
  }));
export const definirConfig = (c: Config) => alterarAnalise((d) => ({ ...d, config: c }));

/** Guarda (ou substitui) o resumo da análise do dia no histórico. Só grava se algo mudou. */
export function registrarHistorico(a: Analise) {
  const r = resumir(a);
  const atual = dados.historico.find((h) => h.data === r.data);
  if (atual && JSON.stringify(atual.produtos) === JSON.stringify(r.produtos)) return;
  alterarAnalise((d) => ({ ...d, historico: guardar(d.historico, r) }));
}
export const apagarDia = (data: string) =>
  alterarAnalise((d) => ({ ...d, historico: d.historico.filter((h) => h.data !== data) }));

/* ---------------- Cadastro de mínimos e produtos novos ---------------- */

function registrarCadastro(
  d: DadosAnalise,
  muds: Mudanca[],
  arquivo: string,
  tipo: TipoCadastro,
): DadosAnalise {
  const conta = (t: Mudanca["tipo"]) => muds.filter((m) => m.tipo === t).length;
  return {
    ...d,
    referencia: aplicar(d.referencia, muds),
    referenciaFonte: `atualizada em ${new Date().toLocaleDateString("pt-BR")} (${arquivo})`,
    referenciaLog: [
      {
        data: new Date().toISOString(),
        arquivo,
        tipo: tipo === "minimo" ? "Estoque mínimo" : "Produtos novos",
        alterados: conta("altera"),
        novos: conta("novo"),
        recusados: conta("recusado"),
      },
      ...d.referenciaLog,
    ].slice(0, 100),
  };
}

/** Grava as mudanças aprovadas na prévia. */
export const aplicarCadastro = (muds: Mudanca[], arquivo: string, tipo: TipoCadastro) =>
  alterarAnalise((d) => registrarCadastro(d, muds, arquivo, tipo));

/** Edição manual de um produto do cadastro (mínimo ou classe). */
export function editarReferencia(
  codigo: string,
  campos: { minimo?: number | null; classe?: "A" | "B" | "C" },
) {
  alterarAnalise((d) => ({
    ...d,
    referencia: d.referencia.map((r) =>
      r.codigo === codigo
        ? {
            ...r,
            ...campos,
            origem: "Editado na tela",
            atualizadoEm: new Date().toLocaleDateString("pt-BR"),
          }
        : r,
    ),
  }));
}
