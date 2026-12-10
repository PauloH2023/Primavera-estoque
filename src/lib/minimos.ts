/**
 * Estoque mínimo e classe ABC da Tabela de Referência (Produtos e mínimos),
 * disponíveis para o app inteiro.
 *
 * Por quê: a atualização pela tela "Importar Chronos" (PDFs) trazia o saldo, mas
 * NÃO o mínimo — e todos os produtos ficavam "sem mínimo definido", zerando o
 * indicador "Abaixo do mínimo". Agora, quando o produto não tem mínimo próprio,
 * vale o mínimo da Tabela de Referência.
 */
import { REFERENCIA_PADRAO, type RefItem } from "./analise/referencia";

let mapa: Map<string, RefItem> | null = null;

/** Chamado pela tela de análise sempre que a Tabela de Referência muda. */
export function definirReferencia(ref: RefItem[]) {
  mapa = new Map(ref.map((r) => [String(r.codigo).trim(), r]));
}

function carregar() {
  if (mapa) return mapa;
  let ref: RefItem[] = REFERENCIA_PADRAO;
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem("primavera-analise-v1") : null;
    const p = raw ? (JSON.parse(raw) as { referencia?: RefItem[] }) : null;
    if (p?.referencia?.length) ref = p.referencia;
  } catch {
    /* ilegível: usa a tabela padrão */
  }
  definirReferencia(ref);
  return mapa!;
}

/** Mínimo da Tabela de Referência para o código (null se não houver). */
export const minimoReferencia = (codigo: string) =>
  carregar().get(String(codigo).trim())?.minimo ?? null;

/** Classe ABC da Tabela de Referência para o código. */
export const classeReferencia = (codigo: string) =>
  carregar().get(String(codigo).trim())?.classe ?? null;
