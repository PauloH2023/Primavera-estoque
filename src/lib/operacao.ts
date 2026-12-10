/**
 * ============================================================================
 * PRIMAVERA Estoque — operacao.ts
 * ----------------------------------------------------------------------------
 * "Ações" dos módulos operacionais. Cada função aqui altera os dados salvos
 * (via setState) e SEMPRE registra quem fez e quando, para auditoria.
 *
 * Módulos:
 *   1. Conferência Físico × Sistema
 *   2. Ajustes com motivo (pendente → aprovado → lançado no Chronos)
 *   3. Produção → Estoque (pallets)
 *   4. Inventário cíclico/geral (1ª contagem → 2ª contagem → conciliação)
 *
 * Importante: nada aqui altera o saldo vindo do Chronos. O saldo só muda
 * quando uma nova importação (PDF, Excel ou API) trouxer o número do ERP.
 * ============================================================================
 */
import {
  getState,
  produtoInativo,
  setState,
  uid,
  type Ajuste,
  type Conferencia,
  type Inventario,
  type ItemConferencia,
  type MotivoAjuste,
  type Pallet,
  type Product,
  type StatusPallet,
} from "./store";
import {
  acharGtin,
  converterContagem,
  fichaDe,
  normalizarUnid,
  separarMultiplicador,
  type ContagemEmbalagens,
} from "./fichas";

import { normalizar, sugerirProdutos } from "./buscaProduto";

const agora = () => new Date().toISOString();
const usuario = () => getState().rules.usuario || "Auxiliar de Logística";

/**
 * Lê o que foi digitado ou bipado: código do produto ou GTIN de qualquer
 * embalagem (UND, PCT, FARDO, KG). Diz também qual embalagem foi lida.
 * Quando o produto está inativo no Chronos, volta com `inativo: true`
 * (quem chamou decide: as telas avisam e não lançam).
 */
export function lerCodigo(
  termo: string,
): { produto: Product; embalagem: string | null; inativo: boolean } | null {
  const t = termo.trim().toLowerCase();
  if (!t) return null;
  const { produtos } = getState();
  const direto =
    produtos[termo.trim()] ?? Object.values(produtos).find((p) => p.codigo.toLowerCase() === t);
  if (direto)
    return { produto: direto, embalagem: null, inativo: produtoInativo(direto.codigo) };
  const digitos = termo.replace(/\D/g, "");
  const g = digitos.length >= 6 ? acharGtin(digitos) : null;
  const p = g ? produtos[g.codigo] : undefined;
  if (p && g) return { produto: p, embalagem: g.unid, inativo: produtoInativo(p.codigo) };
  // Digitou o nome: aceita nome exato ou um único produto que combine.
  if (/[a-z]/i.test(termo)) {
    const sug = sugerirProdutos(Object.values(produtos), termo, 2);
    const exato = sug.find((x) => normalizar(x.nome) === normalizar(termo));
    if (exato)
      return { produto: exato, embalagem: null, inativo: produtoInativo(exato.codigo) };
    if (sug.length === 1)
      return { produto: sug[0]!, embalagem: null, inativo: produtoInativo(sug[0]!.codigo) };
  }
  return null;
}

/**
 * O código bipado é de um produto inativo? Devolve o aviso (ou null).
 * Serve também quando o produto nem está no cadastro (só a ficha com o
 * código): nesse caso o aviso mostra o código, sem o nome.
 */
export function avisoInativo(termo: string): string | null {
  const digitos = termo.replace(/\D/g, "");
  if (digitos.length < 6) return null;
  const g = acharGtin(digitos);
  if (!g || !produtoInativo(g.codigo)) return null;
  const p = getState().produtos[g.codigo];
  return p
    ? `"${p.nome}" está inativo no Chronos — não dá para lançar.`
    : `O produto ${g.codigo} está inativo no Chronos — não dá para lançar.`;
}

/**
 * Leitura com multiplicador para campos de "código + quantidade":
 * "150*GTIN" → produto, embalagem lida e a quantidade JÁ CONVERTIDA para a
 * unidade do sistema (ex.: 150 fardos num produto em PCT, com 1 FD = 12 PCT,
 * vira 1800). Devolve null se não houver multiplicador no texto.
 */
export function lerComMultiplicador(
  termo: string,
):
  | null
  | { erro: string }
  | {
      erro: null;
      produto: Product;
      embalagem: string | null;
      qtd: number;
      qtdSistema: number;
      inativo: false;
    } {
  if (!/^\s*\d+(?:[.,]\d+)?\s*[*xX×]/.test(termo)) return null;
  const m = separarMultiplicador(termo);
  if (!m) return { erro: "Multiplicador inválido. Use, por exemplo, 150* e bipe o código." };
  const lido = lerCodigo(m.codigo);
  if (!lido) return { erro: `Código "${m.codigo}" não encontrado.` };
  if (lido.inativo)
    return { erro: `"${lido.produto.nome}" está inativo no Chronos — não dá para lançar.` };
  const { produto, embalagem } = lido;
  const r = converterContagem(
    { [embalagem ?? produto.unidade]: m.qtd },
    produto.unidade,
    fichaDe(produto.codigo),
  );
  if (r.erro !== null) return { erro: `${produto.nome}: ${r.erro}` };
  return { erro: null, produto, embalagem, qtd: m.qtd, qtdSistema: r.total, inativo: false };
}

/** Localiza um produto pelo código ou pelo GTIN de qualquer embalagem. */
export function acharProduto(termo: string): Product | null {
  return lerCodigo(termo)?.produto ?? null;
}

/* ======================= 1. CONFERÊNCIA ======================= */

/** Retorna a conferência aberta, ou cria uma nova. */
export function abrirConferencia(): string {
  const aberta = getState().conferencias.find((c) => c.status === "aberta");
  if (aberta) return aberta.id;
  const nova: Conferencia = {
    id: uid(),
    inicio: agora(),
    fim: null,
    usuario: usuario(),
    status: "aberta",
    itens: [],
    observacao: "",
  };
  setState((s) => ({ ...s, conferencias: [nova, ...s.conferencias] }));
  return nova.id;
}

/**
 * Registra (ou substitui) a contagem de um produto na conferência.
 * `somar = true` soma à quantidade já contada (útil ao bipar caixa por caixa).
 */
export function registrarContagem(confId: string, p: Product, fisico: number, somar = false) {
  setState((s) => ({
    ...s,
    conferencias: s.conferencias.map((c) => {
      if (c.id !== confId) return c;
      const existente = c.itens.find((i) => i.codigo === p.codigo);
      const item: ItemConferencia = {
        codigo: p.codigo,
        nome: p.nome,
        unidade: p.unidade,
        sistema: existente?.sistema ?? p.saldo, // congela o saldo do 1º registro
        fisico: somar && existente ? existente.fisico + fisico : fisico,
        contadoEm: agora(),
      };
      return { ...c, itens: [item, ...c.itens.filter((i) => i.codigo !== p.codigo)] };
    }),
  }));
}

/** Soma duas contagens por embalagem (unid → quantidade). */
function somarContagens(a: ContagemEmbalagens, b: ContagemEmbalagens): ContagemEmbalagens {
  const out: ContagemEmbalagens = {};
  for (const [u, q] of [...Object.entries(a), ...Object.entries(b)]) {
    const k = normalizarUnid(u);
    out[k] = +((out[k] ?? 0) + q).toFixed(4);
  }
  return out;
}

/**
 * Registra a contagem feita por embalagem (FARDO, PCT, UND). O app converte
 * para a unidade do sistema usando as conversões da ficha do produto.
 * `somar = true` soma ao que já foi contado (bipagem). Lança erro com a
 * explicação quando falta conversão ou a unidade do sistema não é UND/PCT/FD.
 */
export function registrarContagemEmbalagens(
  confId: string,
  p: Product,
  c: ContagemEmbalagens,
  somar = false,
): number {
  const conf = getState().conferencias.find((x) => x.id === confId);
  const existente = conf?.itens.find((i) => i.codigo === p.codigo);
  let base: ContagemEmbalagens = {};
  if (somar && existente)
    // contagem antiga só com o total: vale como unidade do sistema
    base = existente.porEmbalagem ?? { [normalizarUnid(p.unidade)]: existente.fisico };
  const soma = somarContagens(base, c);
  const r = converterContagem(soma, p.unidade, fichaDe(p.codigo));
  if (r.erro !== null) throw new Error(r.erro);
  setState((s) => ({
    ...s,
    conferencias: s.conferencias.map((x) => {
      if (x.id !== confId) return x;
      const item: ItemConferencia = {
        codigo: p.codigo,
        nome: p.nome,
        unidade: p.unidade,
        sistema: existente?.sistema ?? p.saldo,
        fisico: r.total,
        contadoEm: agora(),
        porEmbalagem: soma,
      };
      return { ...x, itens: [item, ...x.itens.filter((i) => i.codigo !== p.codigo)] };
    }),
  }));
  return r.total;
}

export function removerContagem(confId: string, codigo: string) {
  setState((s) => ({
    ...s,
    conferencias: s.conferencias.map((c) =>
      c.id === confId ? { ...c, itens: c.itens.filter((i) => i.codigo !== codigo) } : c,
    ),
  }));
}

/** Finaliza a conferência e gera um ajuste PENDENTE para cada diferença. */
export function finalizarConferencia(confId: string, observacao: string) {
  const c = getState().conferencias.find((x) => x.id === confId);
  if (!c) return 0;
  const difs = c.itens.filter((i) => i.fisico !== i.sistema);
  const novos = difs.map((i) => novoAjuste({ ...i, origem: "conferencia", origemId: c.id }));
  setState((s) => ({
    ...s,
    conferencias: s.conferencias.map((x) =>
      x.id === confId ? { ...x, status: "finalizada", fim: agora(), observacao } : x,
    ),
    ajustes: [...novos, ...s.ajustes],
  }));
  return novos.length;
}

/* ======================= 2. AJUSTES ======================= */

function novoAjuste(d: {
  codigo: string;
  nome: string;
  unidade: string;
  sistema: number;
  fisico: number;
  origem: Ajuste["origem"];
  origemId: string | null;
  motivo?: MotivoAjuste | null;
  observacao?: string;
}): Ajuste {
  return {
    id: uid(),
    criadoEm: agora(),
    criadoPor: usuario(),
    codigo: d.codigo,
    nome: d.nome,
    unidade: d.unidade,
    sistema: d.sistema,
    fisico: d.fisico,
    diferenca: +(d.fisico - d.sistema).toFixed(4),
    motivo: d.motivo ?? null,
    observacao: d.observacao ?? "",
    origem: d.origem,
    origemId: d.origemId,
    status: "pendente",
    historico: [{ data: agora(), usuario: usuario(), acao: `Criado (${d.origem})` }],
  };
}

/** Ajuste avulso, digitado à mão. */
export function criarAjusteManual(
  p: Product,
  fisico: number,
  motivo: MotivoAjuste,
  observacao: string,
) {
  const a = novoAjuste({
    codigo: p.codigo,
    nome: p.nome,
    unidade: p.unidade,
    sistema: p.saldo,
    fisico,
    origem: "manual",
    origemId: null,
    motivo,
    observacao,
  });
  setState((s) => ({ ...s, ajustes: [a, ...s.ajustes] }));
}

/** Muda o status do ajuste, sempre gravando no histórico. */
export function moverAjuste(
  id: string,
  status: Ajuste["status"],
  extra: { motivo?: MotivoAjuste | undefined; observacao?: string | undefined } = {},
) {
  const rotulo = {
    pendente: "Voltou para pendente",
    aprovado: "Aprovado",
    lancado: "Lançado no Chronos",
    rejeitado: "Rejeitado",
  }[status];
  setState((s) => ({
    ...s,
    ajustes: s.ajustes.map((a) =>
      a.id !== id
        ? a
        : {
            ...a,
            status,
            motivo: extra.motivo ?? a.motivo,
            observacao: extra.observacao ?? a.observacao,
            historico: [
              ...a.historico,
              {
                data: agora(),
                usuario: usuario(),
                acao: `${rotulo}${extra.motivo ? ` · motivo: ${extra.motivo}` : ""}${extra.observacao ? ` · ${extra.observacao}` : ""}`,
              },
            ],
          },
    ),
  }));
}

/* ======================= 3. PRODUÇÃO → ESTOQUE ======================= */

export const statusPalletLabel: Record<StatusPallet, string> = {
  aguardando: "⏳ Aguardando",
  recebido: "📦 Recebido",
  conferido: "✅ Conferido",
  lancado: "🧾 Lançado no Chronos",
};
export const proximoStatus: Record<StatusPallet, StatusPallet | null> = {
  aguardando: "recebido",
  recebido: "conferido",
  conferido: "lancado",
  lancado: null,
};

export function criarPallet(d: {
  etiqueta: string;
  produto: Product;
  quantidade: number;
  lote: string;
  turno: string;
}) {
  const p: Pallet = {
    id: uid(),
    etiqueta: d.etiqueta.trim() || `PL-${Date.now().toString().slice(-6)}`,
    codigo: d.produto.codigo,
    nome: d.produto.nome,
    unidade: d.produto.unidade,
    quantidade: d.quantidade,
    conferida: null,
    lote: d.lote,
    turno: d.turno,
    status: "aguardando",
    criadoEm: agora(),
    historico: [
      { data: agora(), usuario: usuario(), status: "aguardando", obs: "Informado pela produção" },
    ],
  };
  setState((s) => ({ ...s, pallets: [p, ...s.pallets] }));
}

/**
 * Avança o pallet para a próxima etapa.
 * Na etapa "conferido" é obrigatório informar a quantidade contada.
 * Se a contagem for diferente do informado pela produção, gera um ajuste pendente.
 */
export function avancarPallet(id: string, obs = "", conferida?: number) {
  const p = getState().pallets.find((x) => x.id === id);
  if (!p) return;
  const prox = proximoStatus[p.status];
  if (!prox) return;
  const qtdConf = prox === "conferido" ? (conferida ?? p.quantidade) : p.conferida;
  const ajuste =
    prox === "conferido" && qtdConf != null && qtdConf !== p.quantidade
      ? novoAjuste({
          codigo: p.codigo,
          nome: p.nome,
          unidade: p.unidade,
          sistema: p.quantidade,
          fisico: qtdConf,
          origem: "producao",
          origemId: p.id,
          motivo: "Produção não lançada",
          observacao: `Pallet ${p.etiqueta}: produção informou ${p.quantidade}, contado ${qtdConf}`,
        })
      : null;
  setState((s) => ({
    ...s,
    pallets: s.pallets.map((x) =>
      x.id === id
        ? {
            ...x,
            status: prox,
            conferida: qtdConf,
            historico: [...x.historico, { data: agora(), usuario: usuario(), status: prox, obs }],
          }
        : x,
    ),
    ajustes: ajuste ? [ajuste, ...s.ajustes] : s.ajustes,
  }));
}

export function excluirPallet(id: string) {
  setState((s) => ({ ...s, pallets: s.pallets.filter((p) => p.id !== id) }));
}

/* ======================= 4. INVENTÁRIO ======================= */

/** Cria um inventário com a lista de produtos escolhida (saldo do sistema é congelado). */
export function criarInventario(nome: string, tipo: Inventario["tipo"], produtos: Product[]) {
  const inv: Inventario = {
    id: uid(),
    nome: nome.trim() || `Inventário ${new Date().toLocaleDateString("pt-BR")}`,
    tipo,
    criadoEm: agora(),
    usuario: usuario(),
    etapa: "contagem1",
    finalizadoEm: null,
    itens: produtos.map((p) => ({
      codigo: p.codigo,
      nome: p.nome,
      unidade: p.unidade,
      sistema: p.saldo,
      c1: null,
      c2: null,
      final: null,
    })),
  };
  setState((s) => ({ ...s, inventarios: [inv, ...s.inventarios] }));
  return inv.id;
}

export function contarInventario(
  id: string,
  codigo: string,
  campo: "c1" | "c2" | "final",
  valor: number | null,
) {
  setState((s) => ({
    ...s,
    inventarios: s.inventarios.map((inv) =>
      inv.id !== id
        ? inv
        : {
            ...inv,
            itens: inv.itens.map((i) => (i.codigo === codigo ? { ...i, [campo]: valor } : i)),
          },
    ),
  }));
}

/** Itens que precisam de 2ª contagem: 1ª contagem diferente do sistema. */
export const precisaC2 = (i: Inventario["itens"][number]) => i.c1 != null && i.c1 !== i.sistema;

/**
 * Registra a 1ª ou 2ª contagem do inventário feita por embalagem (FARDO, PCT,
 * UND), convertendo para a unidade do sistema. `somar = true` soma ao que já
 * foi contado (bipagem). Lança erro quando falta conversão.
 */
export function contarInventarioEmbalagens(
  id: string,
  codigo: string,
  campo: "c1" | "c2",
  c: ContagemEmbalagens | null,
  somar = false,
): number | null {
  const inv = getState().inventarios.find((x) => x.id === id);
  const item = inv?.itens.find((i) => i.codigo === codigo);
  if (!inv || !item) throw new Error("Item não faz parte deste inventário.");
  const chaveEmb = campo === "c1" ? "c1Emb" : "c2Emb";
  if (c === null) {
    setState((s) => ({
      ...s,
      inventarios: s.inventarios.map((x) =>
        x.id !== id
          ? x
          : {
              ...x,
              itens: x.itens.map((i) =>
                i.codigo === codigo ? { ...i, [campo]: null, [chaveEmb]: undefined } : i,
              ),
            },
      ),
    }));
    return null;
  }
  const soma = somarContagens(somar ? (item[chaveEmb] ?? {}) : {}, c);
  const r = converterContagem(soma, item.unidade, fichaDe(codigo));
  if (r.erro !== null) throw new Error(r.erro);
  setState((s) => ({
    ...s,
    inventarios: s.inventarios.map((x) =>
      x.id !== id
        ? x
        : {
            ...x,
            itens: x.itens.map((i) =>
              i.codigo === codigo ? { ...i, [campo]: r.total, [chaveEmb]: soma } : i,
            ),
          },
    ),
  }));
  return r.total;
}

/**
 * Sugestão automática do valor final:
 *  - 1ª igual ao sistema → sistema
 *  - 2ª igual à 1ª → confirmado
 *  - 2ª igual ao sistema → sistema (1ª foi erro de contagem)
 *  - senão → precisa decisão manual (null)
 */
export function sugestaoFinal(i: Inventario["itens"][number]): number | null {
  if (i.c1 == null) return null;
  if (!precisaC2(i)) return i.c1;
  if (i.c2 == null) return null;
  if (i.c2 === i.c1) return i.c2;
  if (i.c2 === i.sistema) return i.sistema;
  return null;
}

/** Avança a etapa do inventário. Na conciliação, gera ajustes pendentes para as diferenças. */
export function avancarInventario(id: string) {
  const inv = getState().inventarios.find((x) => x.id === id);
  if (!inv) return;
  if (inv.etapa === "contagem1") {
    const algumC2 = inv.itens.some(precisaC2);
    setState((s) => ({
      ...s,
      inventarios: s.inventarios.map((x) =>
        x.id !== id
          ? x
          : {
              ...x,
              etapa: algumC2 ? "contagem2" : "conciliacao",
              itens: x.itens.map((i) => ({ ...i, final: algumC2 ? i.final : sugestaoFinal(i) })),
            },
      ),
    }));
  } else if (inv.etapa === "contagem2") {
    setState((s) => ({
      ...s,
      inventarios: s.inventarios.map((x) =>
        x.id !== id
          ? x
          : {
              ...x,
              etapa: "conciliacao",
              itens: x.itens.map((i) => ({ ...i, final: i.final ?? sugestaoFinal(i) })),
            },
      ),
    }));
  } else if (inv.etapa === "conciliacao") {
    const novos = inv.itens
      .filter((i) => i.final != null && i.final !== i.sistema)
      .map((i) =>
        novoAjuste({
          codigo: i.codigo,
          nome: i.nome,
          unidade: i.unidade,
          sistema: i.sistema,
          fisico: i.final!,
          origem: "inventario",
          origemId: inv.id,
          observacao: `Inventário "${inv.nome}" · 1ª: ${i.c1 ?? "—"} · 2ª: ${i.c2 ?? "—"}`,
        }),
      );
    setState((s) => ({
      ...s,
      inventarios: s.inventarios.map((x) =>
        x.id === id ? { ...x, etapa: "finalizado", finalizadoEm: agora() } : x,
      ),
      ajustes: [...novos, ...s.ajustes],
    }));
    return novos.length;
  }
  return 0;
}

export function excluirInventario(id: string) {
  setState((s) => ({ ...s, inventarios: s.inventarios.filter((i) => i.id !== id) }));
}
