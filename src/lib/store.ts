/**
 * ============================================================================
 * PRIMAVERA Estoque — store.ts
 * ----------------------------------------------------------------------------
 * "Banco de dados" do aplicativo. Tudo fica salvo no navegador deste PC
 * (localStorage), 100% offline. NÃO existe servidor.
 *
 * Como funciona:
 *   - `state` é o objeto com todos os dados (produtos, conferências, pallets...).
 *   - `setState(fn)` altera os dados, grava no navegador e avisa as telas.
 *   - `useAppState()` é o "gancho" que as telas usam para ler os dados.
 *
 * Regra de ouro: o Chronos é o ERP oficial. Este app NUNCA altera o Chronos;
 * ele só lê (PDF, Excel ou API) e registra o que precisa ser lançado lá.
 * ============================================================================
 */
import { useMemo, useSyncExternalStore } from "react";
import { DESCONTINUADOS_PADRAO, definirDescontinuados, filtrarElegiveis } from "./elegivel";
import { minimoReferencia } from "./minimos";

export type Product = {
  codigo: string;
  nome: string;
  unidade: string;
  categoria: string;
  saldo: number;
  minimo: number | null;
  consumo: number | null;
  curva?: "A" | "B" | "C" | null;
  divergencia?: string | null;
  preco?: number | null; // preço de venda (Tabela do Cronos) — preenche o valor em avarias/devoluções
};

export type ImportRecord = {
  id: string;
  arquivo: string;
  data: string;
  usuario: string;
  tipo: string;
  registros: number;
  novos: number;
  atualizados: number;
  ignorados: number;
  erros: string[];
};

export type Snapshot = {
  importId: string;
  data: string;
  arquivo: string;
  itens: { codigo: string; saldo: number }[];
};

/* ---------- Módulos operacionais (novos) ---------- */

/** Motivos aceitos para um ajuste de estoque. Edite a lista se precisar. */
export const MOTIVOS_AJUSTE = [
  "Avaria",
  "Perda / extravio",
  "Vencimento",
  "Erro de lançamento",
  "Erro de contagem anterior",
  "Produção não lançada",
  "Devolução não lançada",
  "Consumo interno",
  "Outro",
] as const;
export type MotivoAjuste = (typeof MOTIVOS_AJUSTE)[number];

/** Um item contado na bancada (Conferência Físico × Sistema). */
export type ItemConferencia = {
  codigo: string;
  nome: string;
  unidade: string;
  sistema: number; // saldo do Chronos no momento da contagem
  fisico: number; // quantidade contada fisicamente
  contadoEm: string;
  /** Contagem por embalagem (unid → quantidade), quando contado por embalagem. */
  porEmbalagem?: Record<string, number> | undefined;
};

export type Conferencia = {
  id: string;
  inicio: string;
  fim: string | null;
  usuario: string;
  status: "aberta" | "finalizada";
  itens: ItemConferencia[];
  observacao: string;
};

/**
 * Ajuste de estoque. O app NÃO corrige o saldo sozinho: o ajuste nasce
 * "pendente", alguém aprova com motivo, e o auxiliar marca "lançado no Chronos"
 * depois de fazer a correção no ERP. Assim fica tudo auditável.
 */
export type Ajuste = {
  id: string;
  criadoEm: string;
  criadoPor: string;
  codigo: string;
  nome: string;
  unidade: string;
  sistema: number;
  fisico: number;
  diferenca: number; // fisico - sistema (positivo = sobra, negativo = falta)
  motivo: MotivoAjuste | null;
  observacao: string;
  origem: "conferencia" | "inventario" | "producao" | "manual";
  origemId: string | null;
  status: "pendente" | "aprovado" | "lancado" | "rejeitado";
  historico: { data: string; usuario: string; acao: string }[];
};

/** Pallet que vem da fábrica para o estoque. */
export type StatusPallet = "aguardando" | "recebido" | "conferido" | "lancado";
export type Pallet = {
  id: string;
  etiqueta: string; // número do pallet / etiqueta
  codigo: string;
  nome: string;
  unidade: string;
  quantidade: number; // quantidade informada pela produção
  conferida: number | null; // quantidade contada no recebimento
  lote: string;
  turno: string;
  status: StatusPallet;
  criadoEm: string;
  historico: { data: string; usuario: string; status: StatusPallet; obs: string }[];
};

/** Ficha de contagem de mercadorias recebidas (Produção → Estoque), igual à ficha de papel. */
export type EmbalagemRecebida = "FD" | "PCT" | "CX" | "UN";
export type ItemRecebimento = {
  id: string;
  hora: string; // HH:MM
  codigo: string;
  nome: string;
  unidade: string; // unidade do sistema
  qtd: Record<EmbalagemRecebida, number>;
  pallets?: number; // quantos pallets chegaram desse produto
  totalUN: number | null; // null = falta informar quantas UN tem a embalagem
};
export type FichaRecebimento = {
  id: string;
  numero: string; // FR-2026-0001
  data: string; // AAAA-MM-DD
  turno: "Manhã" | "Tarde" | "Noite";
  responsavel: string;
  origem: string;
  destino: string;
  itens: ItemRecebimento[];
  observacao: string;
  status: "aberta" | "finalizada" | "lancada";
  criadoEm: string;
  historico: { data: string; usuario: string; acao: string }[];
};

/** Recebimentos da produção (fichas + pallets do modelo antigo) para os contadores. */
export function resumoRecebimento(s: Pick<State, "recebimentos" | "pallets">) {
  const fichas = s.recebimentos ?? [];
  const pal = (st: FichaRecebimento["status"]) =>
    fichas
      .filter((f) => f.status === st)
      .reduce((t, f) => t + f.itens.reduce((u, i) => u + (i.pallets ?? 0), 0), 0);
  const antigos = s.pallets.filter((p) => p.status !== "lancado");
  return {
    fichasAbertas: fichas.filter((f) => f.status === "aberta").length,
    fichasALancar: fichas.filter((f) => f.status === "finalizada").length,
    palletsEmContagem: pal("aberta") + antigos.filter((p) => p.status !== "conferido").length,
    palletsALancar: pal("finalizada") + antigos.filter((p) => p.status === "conferido").length,
  };
}

/** Inventário cíclico ou geral: 1ª contagem → 2ª contagem → conciliação. */
export type ItemInventario = {
  codigo: string;
  nome: string;
  unidade: string;
  sistema: number;
  c1: number | null;
  c2: number | null;
  final: number | null;
  /** Como cada contagem foi feita por embalagem (quando contado em FARDO/PCT/UND). */
  c1Emb?: Record<string, number> | undefined;
  c2Emb?: Record<string, number> | undefined;
};
export type Inventario = {
  id: string;
  nome: string;
  tipo: "ciclico" | "geral";
  criadoEm: string;
  usuario: string;
  etapa: "contagem1" | "contagem2" | "conciliacao" | "finalizado";
  itens: ItemInventario[];
  finalizadoEm: string | null;
};

/* ---------- Registro do Mês (anotações manuais do auxiliar) ---------- */

/** Tipos de atividade do Registro do Mês. Edite a lista se precisar. */
export const TIPOS_REGISTRO = [
  "Lançamento no Chronos",
  "Ajuste",
  "Conferência",
  "Inventário / Contagem",
  "Recebimento",
  "Produção → Estoque",
  "Avaria",
  "Devolução",
  "Transferência",
  "Importação do Chronos",
  "Relatório / Documento",
  "Outro",
] as const;
export type TipoRegistro = (typeof TIPOS_REGISTRO)[number];

/**
 * Anotação manual de algo que foi feito (ex.: "lancei a NF 123 no Chronos").
 * Nunca é apagada: quando não vale mais, fica "cancelado" com o motivo no histórico.
 */
export type RegistroManual = {
  id: string;
  data: string; // dia da atividade (AAAA-MM-DD)
  tipo: TipoRegistro;
  codigo: string; // código do produto (pode ficar vazio)
  produto: string; // descrição do produto (pode ficar vazia)
  unidade: string;
  quantidade: number | null;
  documento: string; // NF, pedido, nº do lançamento...
  descricao: string;
  situacao: "feito" | "pendente" | "cancelado";
  criadoEm: string;
  criadoPor: string;
  historico: { data: string; usuario: string; acao: string }[];
};

/* ---------- Ficha complementar do produto (GTIN, endereço, máximo) ---------- */

/**
 * Dados extras de cada produto, guardados À PARTE da tabela de referência
 * (que alimenta as Respostas Tarefas e não é alterada por aqui).
 */
/**
 * Um código de barras do produto, igual à aba "Código de Barras" do Cronos:
 * cada embalagem (UN, P15, P30, P60, FD-E, CX...) tem o seu código.
 */
export type CodigoBarras = {
  codigo: string; // como está no Cronos (pode ser "Não GTIN")
  unid: string; // UN, P15, P30, P60, FD-E...
  fator: number | null; // quantas UN essa embalagem contém (null = ainda não informado)
};

export type FichaProduto = {
  codigos: CodigoBarras[];
  /** Tabela de conversão do Cronos: unidade → quantas UN contém (ex.: FD-E → 450). */
  conversoes: Record<string, number>;
  endereco: string; // endereço de armazenagem
  maximo: number | null; // estoque máximo (opcional)
  observacao: string;
  atualizadoEm: string;
  historico: { data: string; usuario: string; acao: string }[];
};

/* ---------- Cadastros auxiliares (listas usadas nos formulários) ---------- */

export const LISTAS_AUX = [
  "enderecos",
  "clientes",
  "motoristas",
  "rotas",
  "motivosDevolucao",
  "tiposAvaria",
  "origensAvaria",
] as const;
export type ListaAux = (typeof LISTAS_AUX)[number];

/** Item de um cadastro auxiliar. Nunca é apagado: fica inativo. */
export type ItemAux = {
  id: string;
  codigo: string; // código curto (ex.: A-02-1, código do cliente no Cronos, placa)
  nome: string; // descrição
  detalhe: string; // informação extra (cidade, telefone, observação...)
  documento?: string; // CNPJ/CPF só com números (clientes) — usado ao bipar a NF de devolução
  fantasia?: string; // nome fantasia (clientes), além da razão social em "nome"
  vendedor?: string; // vendedor da carteira do cliente (base do Cronos)
  ativo: boolean;
  criadoEm: string;
  historico: { data: string; usuario: string; acao: string }[];
};

/* ---------- Ocorrências: Avarias & Devoluções ---------- */

export type StatusOcorrencia =
  | "nova"
  | "em_analise"
  | "aguardando_logistica"
  | "aguardando_comercial"
  | "aguardando_financeiro"
  | "aguardando_aprovacao"
  | "aguardando_destinacao"
  | "concluida"
  | "cancelada";

/** Para onde a mercadoria devolvida vai depois da triagem (nunca direto ao disponível). */
export type SituacaoTriagem =
  | "aguardando_analise"
  | "aguardando_comercial"
  | "aguardando_financeiro"
  | "aguardando_liberacao"
  | "bloqueada"
  | "destinada_perda"
  | "outra_destinacao";

export type ItemOcorrencia = {
  codigo: string;
  nome: string;
  unidade: string;
  quantidade: number; // avariada (avaria) ou informada na NF (devolução)
  total: boolean; // avaria total (true) ou parcial (false)
  valorUnit: number | null; // quando disponível
  // Triagem da devolução (recebimento físico)
  qtdConferida?: number | null | undefined;
  embalagem?: "integra" | "danificada" | undefined;
  condicao?: "boa" | "avariada" | "vencida" | "proxima_vencimento" | "violada" | undefined;
  destino?: SituacaoTriagem | undefined;
};

export type StatusBoleto =
  | "nao_aplicavel"
  | "com_boleto"
  | "sem_boleto"
  | "pendente_emissao"
  | "em_analise"
  | "regularizado";

/** Lacre do saco de avaria: nasce pendente e é conferido depois. */
export type Lacre = {
  numero: string;
  situacao: "pendente" | "conferido" | "violado";
  conferidoEm: string | null;
  conferidoPor: string;
};

/** Foto ou documento: o arquivo fica no IndexedDB (anexos.ts); aqui só os dados. */
export type AnexoInfo = { id: string; nome: string; tipo: string; tamanho: number };

export type Ocorrencia = {
  id: string;
  numero: string; // AV-2026-0001 / DV-2026-0001
  tipo: "avaria" | "devolucao";
  data: string; // quando aconteceu (ISO)
  nf: string;
  clienteCodigo: string;
  clienteNome: string;
  motorista: string;
  rota: string;
  origem: string; // origem da avaria
  classificacao: string; // tipo de avaria
  descricao: string;
  lacres: Lacre[]; // lacres dos sacos de avaria
  papel: string; // código de barras do papel de avaria (pedido REP. AVARIA do Cronos)
  pedido: string; // nº do pedido impresso no papel
  vendedor: string;
  nfDevolucao: string; // documento fiscal da devolução
  valorNf?: number; // valor total da NF (R$), informado ou lido do XML
  emissaoNf?: string; // data de emissão da NF (AAAA-MM-DD), informada ou lida do XML
  boleto: StatusBoleto; // situação financeira (informada pelo Financeiro)
  recebidoPor: string; // quem recebeu a mercadoria de volta
  itens: ItemOcorrencia[];
  anexos: AnexoInfo[];
  status: StatusOcorrencia;
  criadoEm: string;
  criadoPor: string;
  historico: { data: string; usuario: string; acao: string }[];
};

/** Configuração da conexão direta com a API do Chronos (opcional). */
/**
 * Como o app se identifica na API do Chronos.
 *   - "fixo": uma chave que não muda (token fixo).
 *   - "login": o app faz login (usuário/senha ou client_id/secret), recebe um
 *     token que EXPIRA (padrão 4 h) e renova sozinho antes de vencer.
 */
export type AuthChronos = {
  modo: "fixo" | "login";
  urlLogin: string; // rota de login, ex.: /auth/token (ou endereço completo)
  formato: "json" | "form" | "query"; // como enviar o login (JSON, formulário ou no endereço — Cronos)
  campoUsuario: string; // nome do campo do usuário no login (ex.: username, client_id)
  campoSenha: string; // nome do campo da senha (ex.: password, client_secret)
  usuario: string;
  senha: string; // fica salva só neste computador
  extras: string; // campos fixos a mais no login, em JSON (ex.: {"grant_type":"password"})
  caminhoToken: string; // onde vem o token na resposta (ex.: access_token, data.token)
  caminhoValidade: string; // onde vem a validade (ex.: expires_in em segundos) — vazio = usar horas
  validadeHoras: number; // validade padrão do token (4 h)
  cabecalho: string; // nome do cabeçalho (ex.: Authorization, X-Api-Key)
  prefixo: string; // antes do token (ex.: "Bearer ")
  tokenAtual: string; // último token recebido
  expiraEm: string | null; // quando ele vence (ISO)
};

export type ChronosApiConfig = {
  ativo: boolean;
  baseUrl: string; // ex.: http://192.168.0.10:8080/api
  token: string; // chave de acesso fornecida pela TI / fornecedor do Chronos (modo "fixo")
  auth: AuthChronos;
  rotaEstoque: string; // ex.: /estoque
  rotaProdutos: string; // ex.: /produtos (opcional)
  paginado: boolean; // percorre ?page=1,2,3… até vir 404/lista vazia (Cronos: /produto/paginado)
  tamanhoPagina: number; // itens por página (Cronos: máximo 500)
  intermediario: boolean; // passa pelo servidor do app (evita bloqueio CORS do navegador)
  /** Nome do campo no JSON do Chronos → campo do app. Use ponto para campos aninhados. */
  campos: {
    codigo: string;
    nome: string;
    saldo: string;
    minimo: string;
    unidade: string;
    consumo: string;
    categoria: string;
    preco: string;
    lista: string;
  };
  ultimoSync: string | null;
};

export type Rules = {
  cobertura: { critico: number; atencao: number; monitorar: number };
  score: {
    negativo: number;
    zerado: number;
    coberturaBaixa: number;
    abaixoMinimo: number;
    divergencia: number;
  };
  prioridade: { p1: number; p2: number; p3: number };
  horasDesatualizado: number;
  usuario: string;
};

export type State = {
  /** Códigos de produtos descontinuados (fora de tudo). Editável em Configurações. */
  descontinuados: string[];
  /**
   * Códigos de produtos inativos no Chronos (a aba "Códigos de barras" alimenta).
   * O código de barras continua registrado, mas o produto não aparece nas
   * sugestões de novos lançamentos e a bipagem avisa que está inativo.
   */
  inativos: string[];
  /** Preço de venda por código (Inventário Geral / Tabela do Cronos). Sobrevive às atualizações diárias. */
  precos: Record<string, number>;
  produtos: Record<string, Product>;
  importacoes: ImportRecord[];
  snapshots: Snapshot[];
  rules: Rules;
  ultimaAtualizacao: string | null;
  fonte: "excel" | "pdf" | "manual" | "api" | null;
  // Módulos operacionais
  conferencias: Conferencia[];
  ajustes: Ajuste[];
  pallets: Pallet[];
  recebimentos: FichaRecebimento[];
  inventarios: Inventario[];
  registros: RegistroManual[];
  fichas: Record<string, FichaProduto>;
  cadastros: Record<ListaAux, ItemAux[]>;
  ocorrencias: Ocorrencia[];
  chronosApi: ChronosApiConfig;
};

export const defaultAuthChronos: AuthChronos = {
  modo: "fixo",
  urlLogin: "/auth/token",
  formato: "json",
  campoUsuario: "username",
  campoSenha: "password",
  usuario: "",
  senha: "",
  extras: "",
  caminhoToken: "access_token",
  caminhoValidade: "expires_in",
  validadeHoras: 4,
  cabecalho: "Authorization",
  prefixo: "Bearer ",
  tokenAtual: "",
  expiraEm: null,
};

export const defaultChronosApi: ChronosApiConfig = {
  ativo: false,
  baseUrl: "",
  token: "",
  auth: defaultAuthChronos,
  rotaEstoque: "/estoque",
  rotaProdutos: "",
  paginado: false,
  tamanhoPagina: 500,
  intermediario: false,
  campos: {
    lista: "",
    codigo: "codigo",
    nome: "descricao",
    saldo: "saldo",
    minimo: "estoqueMinimo",
    unidade: "unidade",
    consumo: "",
    categoria: "grupo",
    preco: "",
  },
  ultimoSync: null,
};

export const defaultRules: Rules = {
  cobertura: { critico: 6, atencao: 15, monitorar: 30 },
  score: { negativo: 30, zerado: 25, coberturaBaixa: 20, abaixoMinimo: 15, divergencia: 10 },
  prioridade: { p1: 40, p2: 25, p3: 10 },
  horasDesatualizado: 24,
  usuario: "Auxiliar de Logística",
};

const defaultState: State = {
  descontinuados: DESCONTINUADOS_PADRAO,
  inativos: [],
  precos: {},
  produtos: {},
  importacoes: [],
  snapshots: [],
  rules: defaultRules,
  ultimaAtualizacao: null,
  fonte: null,
  conferencias: [],
  ajustes: [],
  pallets: [],
  recebimentos: [],
  inventarios: [],
  registros: [],
  fichas: {},
  cadastros: cadastrosPadrao(),
  ocorrencias: [],
  chronosApi: defaultChronosApi,
};

// Nome da "gaveta" no navegador. Não mude, senão os dados antigos somem da tela.
const KEY = "lyra-estoque-v1";
let state: State = defaultState;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      definirDescontinuados(p.descontinuados ?? DESCONTINUADOS_PADRAO);
      state = {
        ...defaultState,
        ...p,
        produtos: comPrecos(filtrarElegiveis(p.produtos ?? {}), p.precos), // limpa KG/materiais de versões antigas
        rules: {
          ...defaultRules,
          ...p.rules,
          cobertura: { ...defaultRules.cobertura, ...p.rules?.cobertura },
          score: { ...defaultRules.score, ...p.rules?.score },
          prioridade: { ...defaultRules.prioridade, ...p.rules?.prioridade },
        },
        // garante que dados salvos por versões antigas ganhem os campos novos
        inativos: p.inativos ?? [],
        conferencias: p.conferencias ?? [],
        ajustes: p.ajustes ?? [],
        pallets: p.pallets ?? [],
        inventarios: p.inventarios ?? [],
        registros: p.registros ?? [],
        fichas: migrarFichas(p.fichas),
        cadastros: { ...cadastrosPadrao(), ...p.cadastros },
        ocorrencias: ((p.ocorrencias ?? []) as Ocorrencia[]).map((o) => ({
          ...o,
          lacres: o.lacres ?? [],
          papel: o.papel ?? "",
          pedido: o.pedido ?? "",
          vendedor: o.vendedor ?? "",
          nfDevolucao: o.nfDevolucao ?? "",
          boleto: o.boleto ?? "nao_aplicavel",
          recebidoPor: o.recebidoPor ?? "",
        })),
        chronosApi: {
          ...defaultChronosApi,
          ...p.chronosApi,
          campos: { ...defaultChronosApi.campos, ...p.chronosApi?.campos },
          auth: { ...defaultAuthChronos, ...p.chronosApi?.auth },
        },
      };
    }
  } catch {
    /* dados locais ilegíveis: mantém estado vazio */
  }
}

/** Listas que já nascem preenchidas (da especificação de Avarias & Devoluções). */
function cadastrosPadrao(): Record<ListaAux, ItemAux[]> {
  const lista = (nomes: string[]): ItemAux[] =>
    nomes.map((nome, i) => ({
      id: `padrao-${i}-${nome}`,
      codigo: String(i + 1).padStart(2, "0"),
      nome,
      detalhe: "",
      ativo: true,
      criadoEm: "",
      historico: [],
    }));
  return {
    enderecos: [],
    clientes: [],
    motoristas: [],
    rotas: [],
    motivosDevolucao: lista([
      "Cliente recusou",
      "Produto errado",
      "Quantidade divergente",
      "Produto avariado",
      "Produto vencido",
      "Produto próximo do vencimento",
      "Pedido cancelado",
      "Erro de separação",
      "Problema comercial",
      "Outros",
    ]),
    tiposAvaria: lista([
      "Embalagem danificada",
      "Produto quebrado",
      "Produto violado",
      "Produto molhado",
      "Produto contaminado",
      "Quantidade danificada parcialmente",
      "Produto impróprio para comercialização",
      "Divergência de mercadoria",
      "Outros",
    ]),
    origensAvaria: lista([
      "Transporte",
      "Carregamento",
      "Descarregamento",
      "Armazenagem",
      "Separação",
      "Recebimento",
      "Cliente",
      "Fornecedor",
      "Outras",
    ]),
  };
}

/** Fichas salvas por versões antigas (GTIN por UND/PCT/FD/KG) ganham o formato de lista. */
function migrarFichas(raw: unknown): Record<string, FichaProduto> {
  type Antiga = Partial<FichaProduto> & {
    gtin?: string;
    gtins?: Record<string, string>;
    undPorPct?: number | null;
    pctPorFd?: number | null;
  };
  const out: Record<string, FichaProduto> = {};
  for (const [cod, f] of Object.entries((raw ?? {}) as Record<string, Antiga>)) {
    let codigos = f.codigos;
    if (!codigos) {
      const g: Record<string, string | undefined> = {
        ...(f.gtin ? { und: f.gtin } : {}),
        ...f.gtins,
      };
      const upp = f.undPorPct ?? null;
      const fd = upp && f.pctPorFd ? upp * f.pctPorFd : null;
      codigos = [
        g["und"] ? { codigo: g["und"], unid: "UN", fator: 1 } : null,
        g["pct"] ? { codigo: g["pct"], unid: "PCT", fator: upp } : null,
        g["fd"] ? { codigo: g["fd"], unid: "FD-E", fator: fd } : null,
        g["kg"] ? { codigo: g["kg"], unid: "KG", fator: null } : null,
      ].filter((x): x is CodigoBarras => !!x);
    }
    out[cod] = {
      codigos,
      conversoes: f.conversoes ?? {},
      endereco: f.endereco ?? "",
      maximo: f.maximo ?? null,
      observacao: f.observacao ?? "",
      atualizadoEm: f.atualizadoEm ?? "",
      historico: f.historico ?? [],
    };
  }
  return out;
}

/** Completa o preço dos produtos com a tabela de preços guardada. */
function comPrecos(produtos: Record<string, Product>, precos: Record<string, number> | undefined) {
  if (!precos) return produtos;
  const out: Record<string, Product> = {};
  for (const [c, p] of Object.entries(produtos))
    out[c] = p.preco == null && precos[c] != null ? { ...p, preco: precos[c] } : p;
  return out;
}

export function setState(fn: (s: State) => State) {
  load();
  state = fn(state);
  // Regra única: produtos em KG, grupos de material e descontinuados nunca ficam guardados
  definirDescontinuados(state.descontinuados);
  state = { ...state, produtos: comPrecos(filtrarElegiveis(state.produtos), state.precos) };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    alert("Não foi possível salvar os dados neste computador (armazenamento cheio).");
  }
  listeners.forEach((l) => l());
}

export function useAppState() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => {
      load();
      return state;
    },
    () => defaultState,
  );
}

export function resetAll() {
  setState(() => ({ ...defaultState }));
}

/** Lê o estado atual fora de um componente (usado pelas ações). */
export function getState() {
  load();
  return state;
}

/** O produto está inativo no Chronos? (o código de barras continua registrado) */
export const produtoInativo = (codigo: string | null | undefined) =>
  !!codigo && getState().inativos.includes(String(codigo).trim());

/** Gera um identificador único. */
export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/* ---------- Backup (cópia de segurança) ---------- */

/** Baixa um arquivo .json com TODOS os dados. Faça isso toda semana. */
export function exportBackup() {
  const blob = new Blob(
    [
      JSON.stringify(
        {
          app: "primavera-estoque",
          versao: 2,
          geradoEm: new Date().toISOString(),
          dados: getState(),
        },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `primavera-estoque-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Restaura um backup .json (substitui os dados atuais). */
export async function importBackup(file: File) {
  const j = JSON.parse(await file.text());
  if (j?.app !== "primavera-estoque" || !j.dados)
    throw new Error("Arquivo não é um backup do PRIMAVERA Estoque.");
  localStorage.setItem(KEY, JSON.stringify(j.dados));
  loaded = false;
  state = defaultState;
  load();
  listeners.forEach((l) => l());
}

/* ---------- Motor de regras ---------- */

export type Level = "critico" | "atencao" | "monitorar" | "normal";
export type Risco = "alto" | "medio" | "baixo" | "nenhum";

export type Analysis = Product & {
  cobertura: number | null;
  negativo: boolean;
  zerado: boolean;
  abaixoMinimo: boolean;
  diferencaMinimo: number | null;
  coberturaNivel: Level | null;
  risco: Risco;
  score: number;
  level: Level;
  motivos: string[];
  acao: string;
};

export function analyze(p0: Product, r: Rules): Analysis {
  // Sem mínimo próprio → vale o mínimo da Tabela de Referência (Produtos e mínimos)
  const p: Product =
    p0.minimo == null && minimoReferencia(p0.codigo) != null
      ? { ...p0, minimo: minimoReferencia(p0.codigo) }
      : p0;
  const cobertura = p.consumo && p.consumo > 0 ? Math.max(p.saldo, 0) / p.consumo : null;
  const negativo = p.saldo < 0;
  const zerado = p.saldo === 0;
  const abaixoMinimo = p.minimo != null && p.saldo < p.minimo;
  const coberturaNivel: Level | null =
    cobertura == null
      ? null
      : cobertura <= r.cobertura.critico
        ? "critico"
        : cobertura <= r.cobertura.atencao
          ? "atencao"
          : cobertura <= r.cobertura.monitorar
            ? "monitorar"
            : "normal";
  const coberturaBaixa = coberturaNivel === "critico" || coberturaNivel === "atencao";

  let risco: Risco = "nenhum";
  if (
    negativo ||
    zerado ||
    coberturaNivel === "critico" ||
    (abaixoMinimo && coberturaNivel === "atencao")
  )
    risco = "alto";
  else if (coberturaNivel === "atencao" || abaixoMinimo) risco = "medio";
  else if (coberturaNivel === "monitorar") risco = "baixo";

  let score = 0;
  const motivos: string[] = [];
  if (negativo) {
    score += r.score.negativo;
    motivos.push("Saldo negativo");
  }
  if (zerado) {
    score += r.score.zerado;
    motivos.push("Saldo zerado");
  }
  if (coberturaBaixa && !negativo && !zerado) {
    score += r.score.coberturaBaixa;
    motivos.push(`Cobertura baixa (${fmtDias(cobertura!)} dias)`);
  }
  if (abaixoMinimo) {
    score += r.score.abaixoMinimo;
    motivos.push("Abaixo do mínimo");
  }
  if (p.divergencia) {
    score += r.score.divergencia;
    motivos.push(`Divergência: ${p.divergencia}`);
  }
  if (p.curva === "A" && score > 0) motivos.push("Curva A");
  if (risco === "alto" && !negativo && !zerado) motivos.push("Possível risco de ruptura");
  score = Math.min(score, 100);

  const level: Level =
    score >= r.prioridade.p1 || negativo
      ? "critico"
      : score >= r.prioridade.p2
        ? "atencao"
        : score >= r.prioridade.p3 || coberturaNivel === "monitorar"
          ? "monitorar"
          : "normal";

  const acao = negativo
    ? "Conferir fisicamente e investigar movimentações no Chronos antes de qualquer ajuste."
    : zerado
      ? "Confirmar fisicamente se o produto está zerado e avaliar reposição."
      : risco === "alto"
        ? "Realizar conferência física e avaliar necessidade de reposição."
        : abaixoMinimo
          ? "Avaliar reposição para voltar ao estoque mínimo."
          : coberturaNivel === "monitorar"
            ? "Acompanhar consumo nos próximos dias."
            : "Nenhuma ação necessária.";

  return {
    ...p,
    cobertura,
    negativo,
    zerado,
    abaixoMinimo,
    diferencaMinimo: p.minimo != null ? p.saldo - p.minimo : null,
    coberturaNivel,
    risco,
    score,
    level,
    motivos,
    acao,
  };
}

export function useAnalysis() {
  const s = useAppState();
  return useMemo(
    () =>
      Object.values(s.produtos)
        .map((p) => analyze(p, s.rules))
        .sort((a, b) => b.score - a.score || a.saldo - b.saldo),
    [s.produtos, s.rules],
  );
}

/* ---------- Formatação ---------- */

export function fmt(n: number | null | undefined, digits = 0) {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** Consumo por dia arredondado (sem casas): 1,71 → 2 · 0,57 → 1 · abaixo de 0,5 → "< 1". */
export function fmtConsumo(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  if (n > 0 && n < 0.5) return "< 1";
  return Math.round(n).toLocaleString("pt-BR");
}

/** Cobertura em dias inteiros, arredondando para baixo (94,5 → 94): nunca promete dia a mais. */
export function fmtDias(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  return Math.max(0, Math.floor(n)).toLocaleString("pt-BR");
}

export function fmtDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

export function ageText(iso: string | null) {
  if (!iso) return "";
  const h = (Date.now() - new Date(iso).getTime()) / 36e5;
  if (h < 1) return `há ${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `há ${Math.round(h)} h`;
  return `há ${Math.round(h / 24)} dias`;
}

export const levelLabel: Record<Level, string> = {
  critico: "CRÍTICO",
  atencao: "ATENÇÃO",
  monitorar: "MONITORAR",
  normal: "NORMAL",
};
export const levelEmoji: Record<Level, string> = {
  critico: "🔴",
  atencao: "🟠",
  monitorar: "🟡",
  normal: "🟢",
};
export const riscoLabel: Record<Risco, string> = {
  alto: "Risco alto",
  medio: "Risco médio",
  baixo: "Risco baixo",
  nenhum: "Sem risco aparente",
};
export const riscoLevel: Record<Risco, Level> = {
  alto: "critico",
  medio: "atencao",
  baixo: "monitorar",
  nenhum: "normal",
};

export const fonteLabel: Record<NonNullable<State["fonte"]>, string> = {
  excel: "Excel importado do Chronos",
  pdf: "PDFs do Chronos",
  manual: "Atualização manual",
  api: "API do Chronos",
};

/**
 * Texto do relatório diário, já formatado para colar no WhatsApp
 * (*negrito* e emojis funcionam no WhatsApp).
 */
export function dailyReport(s: State, a: Analysis[]) {
  const neg = a.filter((x) => x.negativo);
  const zer = a.filter((x) => x.zerado);
  const min = a.filter((x) => x.abaixoMinimo);
  const rup = a.filter((x) => x.risco === "alto");
  const mon = a.filter((x) => x.level === "monitorar");
  const ok = a.filter((x) => x.level === "normal");
  const list = (xs: Analysis[]) =>
    xs
      .slice(0, 15)
      .map((x) => `• ${x.codigo} — ${x.nome}: ${fmt(x.saldo, 2)} ${x.unidade}`)
      .join("\n") || "• Nenhum";

  // Operação do dia
  const hoje = new Date().toDateString();
  const ehHoje = (iso: string | null) => !!iso && new Date(iso).toDateString() === hoje;
  const confHoje = s.conferencias.filter((c) => ehHoje(c.inicio));
  const itensConf = confHoje.flatMap((c) => c.itens);
  const divConf = itensConf.filter((i) => i.fisico !== i.sistema);
  const ajPend = s.ajustes.filter((x) => x.status === "pendente");
  const ajAprov = s.ajustes.filter((x) => x.status === "aprovado");
  const palAguard = s.pallets.filter((p) => p.status !== "lancado");
  const palHoje = s.pallets.filter((p) =>
    p.historico.some((h) => h.status === "lancado" && ehHoje(h.data)),
  );
  const invAbertos = s.inventarios.filter((i) => i.etapa !== "finalizado");

  return `*RELATÓRIO DIÁRIO DE ESTOQUE*
Data: ${new Date().toLocaleDateString("pt-BR")}
Dados de: ${fmtDate(s.ultimaAtualizacao)} (${s.fonte ? fonteLabel[s.fonte] : "—"})

🔴 *CRÍTICOS*
Negativos (${neg.length}):
${list(neg)}
Zerados (${zer.length}):
${list(zer)}
Risco de ruptura (${rup.length}):
${list(rup)}

🟠 *ATENÇÃO*
Abaixo do mínimo (${min.length}):
${list(min)}

🟡 *MONITORAMENTO*: ${mon.length} produtos
🟢 *NORMAL*: ${ok.length} produtos

🧾 *OPERAÇÃO DO DIA*
Itens conferidos: ${itensConf.length} (${divConf.length} com diferença)
Ajustes pendentes de aprovação: ${ajPend.length}
Ajustes aprovados p/ lançar no Chronos: ${ajAprov.length}
Pallets da produção lançados hoje: ${palHoje.length}
Pallets ainda não lançados: ${palAguard.length + resumoRecebimento(s).palletsEmContagem + resumoRecebimento(s).palletsALancar}
Fichas de recebimento para lançar no Cronos: ${resumoRecebimento(s).fichasALancar}
Inventários em andamento: ${invAbertos.length}

📊 *RESUMO*
Total de produtos: ${a.length}
Negativos: ${neg.length}
Zerados: ${zer.length}
Abaixo do mínimo: ${min.length}
Risco de ruptura: ${rup.length}`;
}
