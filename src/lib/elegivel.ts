/**
 * ============================================================================
 * Regra única: o que NÃO é produto para análise de estoque
 * ----------------------------------------------------------------------------
 * Vale para o app inteiro (Dashboard, listas, Conferência, Respostas Tarefas,
 * PDFs, Excel e WhatsApp):
 *   • Unidade KG → fora (regra absoluta do prompt oficial).
 *   • Grupos de material do Inventário (não são produto de venda):
 *     98.xx Imobilizados, 99.01 Matéria-prima, 99.02 Embalagens.
 *   • Grupos de uso interno do Cronos (não são venda): Uso interno de consumo,
 *     Corporativa, Posto de combustível.
 *   • Produtos DESCONTINUADOS (lista editável em Configurações; padrão abaixo)
 *     e grupos descontinuados (05.01 Oleogenas, 05.02 Farinhacenos).
 * Para mudar a regra, altere só este arquivo.
 * ============================================================================
 */

/**
 * Produtos descontinuados — saem de todas as análises, listas, gráficos e PDFs.
 * Padrão (09/12/2026, confirmado pelo usuário): cápsulas que não fazem mais parte do
 * catálogo (não aparecem no "Inventário do Estoque - Geral" do Cronos).
 */
export const DESCONTINUADOS_PADRAO = ["303", "306", "312", "1064"];
let descontinuados = new Set(DESCONTINUADOS_PADRAO);

/** Atualiza a lista em uso (chamado pelo store com a lista salva em Configurações). */
export function definirDescontinuados(codigos: string[] | undefined) {
  descontinuados = new Set((codigos ?? DESCONTINUADOS_PADRAO).map((c) => String(c).trim()));
}

/** O código está na lista de descontinuados? */
export const ehDescontinuado = (codigo: string | number | null | undefined) =>
  descontinuados.has(String(codigo ?? "").trim());

/**
 * Grupos inteiros descontinuados (09/12/2026, decisão do usuário): cápsulas
 * 05.01 Oleogenas e 05.02 Farinhacenos — não fazem mais parte do catálogo.
 */
export const ehGrupoDescontinuado = (grupo: string | null | undefined) => {
  const g = (grupo ?? "").trim();
  return /^05\.0[12]\b/.test(g) || /OLEOGENA|FARINHACENO/i.test(g);
};

/** A unidade é KG? (aceita "KG", "kg", "Kg ") */
export const ehKg = (unidade: string | null | undefined) =>
  (unidade ?? "").trim().toUpperCase() === "KG";

/** O grupo é de material (não é produto de venda)? */
export const ehGrupoMaterial = (grupo: string | null | undefined) => {
  const g = (grupo ?? "").trim();
  return (
    /^9[89]\./.test(g) ||
    /EMBALAGE|MAT[EÉ]RIA[\s-]*PRIMA|IMOBILIZAD|USO\s+INTERNO|CORPORATIV|COMBUST[IÍ]VEL/i.test(g)
  );
};

/** Produto entra nas análises? */
export const elegivel = (p: {
  unidade?: string | null;
  categoria?: string | null;
  grupo?: string | null;
}) =>
  !ehKg(p.unidade) &&
  !ehGrupoMaterial(p.categoria ?? p.grupo) &&
  !ehGrupoDescontinuado(p.categoria ?? p.grupo);

/** Remove os itens não elegíveis de um mapa código → produto. */
export function filtrarElegiveis<T extends { unidade?: string | null; categoria?: string | null }>(
  mapa: Record<string, T>,
) {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(mapa)) if (elegivel(v) && !ehDescontinuado(k)) out[k] = v;
  return out;
}
