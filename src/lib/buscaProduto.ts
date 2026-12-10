/** Busca de produtos por nome ou código, sem diferenciar acentos/maiúsculas. */
import type { Product } from "./store";

export const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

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
    .map((p) => ({ p, n: nota(p) }))
    .filter((x) => x.n >= 0)
    .sort((a, b) => a.n - b.n || a.p.nome.localeCompare(b.p.nome, "pt-BR"))
    .slice(0, limite)
    .map((x) => x.p);
}
