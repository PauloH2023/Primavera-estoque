/**
 * ============================================================================
 * PRIMAVERA Estoque — ocorrencias.ts (Avarias & Devoluções)
 * ----------------------------------------------------------------------------
 * Registro de avarias (e, na próxima etapa, devoluções). Regras:
 *   - número automático por ano: AV-2026-0001 (avaria), DV-2026-0001 (devolução);
 *   - tudo vai para a LINHA DO TEMPO (quem, quando, o quê);
 *   - nada é apagado: ocorrência errada é CANCELADA com motivo;
 *   - concluída não pode ser cancelada;
 *   - valor estimado = quantidade × valor unitário (quando informado);
 *     não é prejuízo definitivo até a análise terminar.
 * O efeito no estoque (bloqueio, liberação, baixa) vem na etapa de destinação.
 * ============================================================================
 */
import {
  getState,
  setState,
  uid,
  type AnexoInfo,
  type ItemOcorrencia,
  type Lacre,
  type SituacaoTriagem,
  type StatusBoleto,
  type Ocorrencia,
  type StatusOcorrencia,
} from "./store";

const agora = () => new Date().toISOString();
const usuario = () => getState().rules.usuario || "Auxiliar de Logística";

export const statusLabel: Record<StatusOcorrencia, string> = {
  nova: "Nova",
  em_analise: "Em análise",
  aguardando_logistica: "Aguardando Logística",
  aguardando_comercial: "Aguardando Comercial",
  aguardando_financeiro: "Aguardando Financeiro",
  aguardando_aprovacao: "Aguardando aprovação",
  aguardando_destinacao: "Aguardando destinação",
  concluida: "Concluída",
  cancelada: "Cancelada",
};

export const boletoLabel: Record<StatusBoleto, string> = {
  nao_aplicavel: "Não aplicável",
  com_boleto: "Com boleto",
  sem_boleto: "Sem boleto",
  pendente_emissao: "Boleto pendente de emissão",
  em_analise: "Boleto em análise",
  regularizado: "Boleto regularizado",
};

/**
 * Situações possíveis na TRIAGEM. "Liberada para retorno ao estoque" não está
 * aqui de propósito: mercadoria devolvida só volta ao disponível na
 * DESTINAÇÃO, com aprovação.
 */
export const triagemLabel: Record<SituacaoTriagem, string> = {
  aguardando_analise: "Aguardando análise",
  aguardando_comercial: "Aguardando decisão comercial",
  aguardando_financeiro: "Aguardando decisão financeira",
  aguardando_liberacao: "Aguardando liberação",
  bloqueada: "Bloqueada",
  destinada_perda: "Destinada à perda",
  outra_destinacao: "Aguardando outra destinação",
};

export const condicaoLabel = {
  boa: "Boa",
  avariada: "Avariada",
  vencida: "Vencida",
  proxima_vencimento: "Próxima do vencimento",
  violada: "Violada",
} as const;

/** Situação geral da devolução a partir da triagem dos itens. */
export function statusDaTriagem(itens: ItemOcorrencia[]): StatusOcorrencia {
  const d = itens.map((i) => i.destino);
  if (d.includes("aguardando_comercial")) return "aguardando_comercial";
  if (d.includes("aguardando_financeiro")) return "aguardando_financeiro";
  if (d.some((x) => x && x !== "aguardando_analise")) return "aguardando_destinacao";
  return "em_analise";
}

/** Itens com quantidade conferida diferente da NF. */
export const divergentes = (itens: ItemOcorrencia[]) =>
  itens.filter((i) => i.qtdConferida != null && i.qtdConferida !== i.quantidade);

/** Próximo número da série do ano: AV-2026-0007. */
export function proximoNumero(
  tipo: Ocorrencia["tipo"],
  ocorrencias: Ocorrencia[],
  data = new Date(),
) {
  const prefixo = `${tipo === "avaria" ? "AV" : "DV"}-${data.getFullYear()}-`;
  const maior = ocorrencias
    .filter((o) => o.numero.startsWith(prefixo))
    .reduce((m, o) => Math.max(m, Number(o.numero.slice(prefixo.length)) || 0), 0);
  return `${prefixo}${String(maior + 1).padStart(4, "0")}`;
}

/** Valor de um item (quantidade × valor unitário). Sem valor unitário — ou com
 * valor inválido (NaN, ex.: dígito antigo que o parser não entendia) — o item
 * não tem valor: volta null em vez de contaminar o total com NaN. */
export const valorItem = (i: ItemOcorrencia) =>
  i.valorUnit == null || !Number.isFinite(i.valorUnit)
    ? null
    : +(i.quantidade * i.valorUnit).toFixed(2);

/** Valor total estimado (só dos itens com valor unitário). */
export const valorEstimado = (o: Pick<Ocorrencia, "itens">) =>
  +o.itens.reduce((t, i) => t + (valorItem(i) ?? 0), 0).toFixed(2);

export type DadosOcorrencia = Omit<
  Ocorrencia,
  "id" | "numero" | "status" | "criadoEm" | "criadoPor" | "historico"
>;

/** Confere os campos obrigatórios. Devolve a lista de problemas (vazia = ok). */
export function validarOcorrencia(d: DadosOcorrencia): string[] {
  const p: string[] = [];
  if (!d.data) p.push("Informe a data e o horário.");
  if (d.tipo === "avaria") {
    if (!d.papel.trim() && !d.nf.trim())
      p.push("Bipe o código do papel da avaria (ou informe a nota fiscal).");
    const dono = d.papel.trim() ? acharPapel(d.papel) : null;
    if (dono) p.push(`O papel ${d.papel} já está na avaria ${dono.numero}.`);
  } else if (!d.nf.trim()) p.push("Informe o número da nota fiscal.");
  if (!d.clienteNome.trim()) p.push("Informe o cliente.");
  if (!d.motorista.trim()) p.push("Informe o motorista responsável.");
  if (!d.rota.trim()) p.push("Informe a rota.");
  if (!d.itens.length) p.push("Inclua pelo menos um produto.");
  d.itens.forEach((i) => {
    if (!(i.quantidade > 0)) p.push(`${i.nome}: quantidade precisa ser maior que zero.`);
    if (i.valorUnit !== null && !(i.valorUnit >= 0)) p.push(`${i.nome}: valor unitário inválido.`);
  });
  if (d.tipo === "avaria") {
    if (!d.origem.trim()) p.push("Escolha a origem da avaria.");
    if (!d.classificacao.trim()) p.push("Escolha o tipo de avaria.");
    if (!d.descricao.trim()) p.push("Escreva a descrição detalhada.");
  } else {
    if (!d.classificacao.trim()) p.push("Escolha o motivo da devolução.");
    if (!d.recebidoPor.trim()) p.push("Informe quem recebeu a mercadoria.");
    d.itens.forEach((i) => {
      if (i.qtdConferida == null || !(i.qtdConferida >= 0))
        p.push(`${i.nome}: informe a quantidade conferida na triagem.`);
      if (!i.embalagem || !i.condicao)
        p.push(`${i.nome}: informe a condição da embalagem e do produto.`);
      if (!i.destino) p.push(`${i.nome}: escolha para onde a mercadoria vai (triagem).`);
    });
  }
  const vistos = new Set<string>();
  for (const l of d.lacres) {
    if (vistos.has(l.numero)) p.push(`Lacre ${l.numero} repetido.`);
    vistos.add(l.numero);
    const dono = acharLacre(l.numero);
    if (dono) p.push(`Lacre ${l.numero} já está na avaria ${dono.numero}.`);
  }
  return p;
}

export function registrarOcorrencia(d: DadosOcorrencia): Ocorrencia {
  const problemas = validarOcorrencia(d);
  if (problemas.length) throw new Error(problemas.join("\n"));
  const difs = divergentes(d.itens);
  const o: Ocorrencia = {
    ...d,
    id: uid(),
    numero: proximoNumero(d.tipo, getState().ocorrencias, new Date(d.data)),
    // Devolução já passa pela triagem no registro; nunca volta direto ao disponível
    status: d.tipo === "devolucao" ? statusDaTriagem(d.itens) : "nova",
    criadoEm: agora(),
    criadoPor: usuario(),
    historico: [
      {
        data: agora(),
        usuario: usuario(),
        acao: `${d.tipo === "devolucao" ? `Devolução recebida por ${d.recebidoPor} · triagem: ${d.itens.map((i) => `${i.nome} → ${i.destino ? triagemLabel[i.destino] : "?"}`).join("; ")}${difs.length ? ` · ⚠ DIVERGÊNCIA em ${difs.length} item(ns)` : ""} · ` : ""}Ocorrência registrada${d.lacres.length ? ` · lacre(s) ${d.lacres.map((l) => l.numero).join(", ")}` : ""}${d.papel ? ` · papel ${d.papel}` : ""}${d.pedido ? ` · pedido ${d.pedido}` : ""} · ${d.itens.length} produto(s) · valor estimado ${valorEstimado(d).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
      },
    ],
  };
  setState((s) => ({ ...s, ocorrencias: [o, ...s.ocorrencias] }));
  return o;
}

function alterar(id: string, fn: (o: Ocorrencia) => Ocorrencia) {
  setState((s) => ({ ...s, ocorrencias: s.ocorrencias.map((o) => (o.id === id ? fn(o) : o)) }));
}

const evento = (o: Ocorrencia, acao: string): Ocorrencia => ({
  ...o,
  historico: [...o.historico, { data: agora(), usuario: usuario(), acao }],
});

/* ----------------------------- Lacres ----------------------------- */

/** Número do lacre como bipado/digitado (sem espaços, maiúsculo). */
export const normalizarLacre = (t: string) => t.trim().toUpperCase().replace(/\s+/g, "");

export const novoLacre = (numero: string): Lacre => ({
  numero: normalizarLacre(numero),
  situacao: "pendente",
  conferidoEm: null,
  conferidoPor: "",
});

/** Ocorrência que tem esse lacre (para não repetir e para abrir ao bipar). */
/** Código do papel de avaria: só números/letras, sem espaços. */
export function normalizarPapel(codigo: string) {
  return codigo.replace(/\s+/g, "").toUpperCase();
}

/** Avaria que já tem esse código de papel (null se for papel novo). */
export function acharPapel(codigo: string, ocorrencias = getState().ocorrencias) {
  const n = normalizarPapel(codigo);
  return n
    ? (ocorrencias.find((o) => o.tipo === "avaria" && normalizarPapel(o.papel) === n) ?? null)
    : null;
}

export function acharLacre(numero: string, ocorrencias = getState().ocorrencias) {
  const n = normalizarLacre(numero);
  return n ? (ocorrencias.find((o) => o.lacres.some((l) => l.numero === n)) ?? null) : null;
}

export const lacreLabel: Record<Lacre["situacao"], string> = {
  pendente: "Pendente",
  conferido: "Conferido (íntegro)",
  violado: "Violado",
};

/** Conferência do lacre: íntegro ou violado (com observação). */
export function conferirLacre(
  id: string,
  numero: string,
  situacao: "conferido" | "violado",
  obs = "",
) {
  if (situacao === "violado" && !obs.trim())
    throw new Error("Descreva o que encontrou no lacre violado.");
  setState((s) => ({
    ...s,
    ocorrencias: s.ocorrencias.map((o) =>
      o.id !== id
        ? o
        : evento(
            {
              ...o,
              lacres: o.lacres.map((l) =>
                l.numero === numero
                  ? { ...l, situacao, conferidoEm: agora(), conferidoPor: usuario() }
                  : l,
              ),
            },
            `Lacre ${numero}: ${lacreLabel[situacao]}${obs.trim() ? ` · ${obs.trim()}` : ""}`,
          ),
    ),
  }));
}

/** Inclui lacre numa ocorrência já registrada. */
export function incluirLacre(id: string, numero: string) {
  const n = normalizarLacre(numero);
  if (!n) throw new Error("Informe o número do lacre.");
  const dono = acharLacre(n);
  if (dono) throw new Error(`Lacre ${n} já está na avaria ${dono.numero}.`);
  alterar(id, (o) =>
    evento({ ...o, lacres: [...o.lacres, novoLacre(n)] }, `Lacre ${n} incluído (pendente)`),
  );
}

/** Anotação na linha do tempo (sem mudar a situação). */
export function anotar(id: string, texto: string) {
  if (!texto.trim()) throw new Error("Escreva a anotação.");
  alterar(id, (o) => evento(o, `Anotação · ${texto.trim()}`));
}

/** Muda a situação, sempre com registro. */
export function mudarStatus(id: string, status: StatusOcorrencia, obs = "") {
  const atual = getState().ocorrencias.find((o) => o.id === id);
  if (!atual) return;
  if (atual.status === "cancelada" || atual.status === "concluida")
    throw new Error(`Ocorrência ${statusLabel[atual.status].toLowerCase()} não muda de situação.`);
  if (status === "cancelada" && !obs.trim()) throw new Error("Informe o motivo do cancelamento.");
  alterar(id, (o) =>
    evento(
      { ...o, status },
      `${statusLabel[o.status]} → ${statusLabel[status]}${obs.trim() ? ` · ${obs.trim()}` : ""}`,
    ),
  );
}

/** Financeiro informa a situação do boleto (não trava o registro operacional). */
export function mudarBoleto(id: string, boleto: StatusBoleto, obs = "") {
  alterar(id, (o) =>
    evento(
      { ...o, boleto },
      `Financeiro · boleto: ${boletoLabel[o.boleto]} → ${boletoLabel[boleto]}${obs.trim() ? ` · ${obs.trim()}` : ""}`,
    ),
  );
}

export function anexar(id: string, anexos: AnexoInfo[]) {
  if (!anexos.length) return;
  alterar(id, (o) =>
    evento(
      { ...o, anexos: [...o.anexos, ...anexos] },
      `Anexado: ${anexos.map((a) => a.nome).join(", ")}`,
    ),
  );
}
