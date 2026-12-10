/** Busca de produtos por nome ou código, sem diferenciar acentos/maiúsculas. */
import { getState, produtoInativo, type Product } from "./store";
import { acharGtin } from "./fichas";

export const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Acha o produto pelo código de barras (bipado ou digitado). Devolve null
 * quando o código não está cadastrado ou o produto está inativo.
 */
export function buscarPorCodigoBarras(
  termo: string,
): { produto: Product; embalagem: string } | null {
  const digitos = termo.replace(/\D/g, "");
  if (digitos.length < 6) return null;
  const g = acharGtin(digitos);
  if (!g) return null;
  const p = getState().produtos[g.codigo];
  if (!p || produtoInativo(g.codigo)) return null;
  return { produto: p, embalagem: g.unid };
}

/**
 * Sugestões para o texto digitado. Só sugere quando há letras (bipe numérico
 * segue direto). Ordem: nome que começa com o texto, depois palavra que começa,
 * depois nome que contém. Várias palavras: todas precisam aparecer.
 */
export function sugerirProdutos(produtos: Product[], termo: string, limite = 30): Product[] {
  const t = normalizar(termo);
  if (!t || !/[a-z]/.test(t)) return [];
  const partes = t.split(/\s+/);
  const nota = (p: Product) => {
    const n = normalizar(p.nome);
    const c = normalizar(p.codigo);
    if (!partes.every((x) => n.includes(x) || c.includes(x))) return -1;
    if (n.startsWith(t)) return 0;
    if (n.split(/\s+/).some((w) => w.startsWith(partes[0]!))) return 1;
    return 2;
  };
  return produtos
    .filter((p) => !produtoInativo(p.codigo)) // inativo não aparece em novos lançamentos
    .map((p) => ({ p, n: nota(p) }))
    .filter((x) => x.n >= 0)
    .sort((a, b) => a.n - b.n || a.p.nome.localeCompare(b.p.nome, "pt-BR"))
    .slice(0, limite)
    .map((x) => x.p);
}
