/**
 * ============================================================================
 * Cadastro manual de produto (sem importar planilha do Chronos)
 * ----------------------------------------------------------------------------
 * Quando o produto não existe na base, o usuário pode cadastrá-lo à mão
 * direto na tela onde estava trabalhando (Ajustes, Avarias, Devoluções,
 * Conferência, Recebimento ou na tela de Estoque).
 *
 * O produto entra em `state.produtos` com saldo 0 — o saldo certo vem do
 * Chronos na próxima importação (Inventário). O preço, se informado, vai
 * para o mapa de preços e já preenche o "Valor estimado" em avarias e
 * devoluções. O código de barras, se informado, vai para a ficha do
 * produto (mesmo lugar da importação da base): depois dá para bipar o
 * código e o app acha o produto.
 *
 * A regra única de elegibilidade vale aqui também: produto em KG, de grupo
 * de material (98/99, matéria-prima, embalagem, uso interno) ou
 * descontinuado NÃO é aceito — o próprio store apagaria o produto ao
 * salvar, então é melhor avisar na hora do que sumir depois.
 * ============================================================================
 */
import { ehDescontinuado, ehGrupoDescontinuado, ehGrupoMaterial, ehKg } from "./elegivel";
import { acharGtin, codigoAceito, normalizarGtin, normalizarUnid } from "./fichas";
import { getState, setState, type Product } from "./store";

export type DadosProdutoManual = {
  codigo: string;
  nome: string;
  unidade: string;
  /** Grupo do Chronos (ex.: "01.01 Temperos"). Opcional. */
  grupo: string;
  /** Preço de venda. Opcional (null = não informado). */
  preco: number | null;
  /** Código de barras (GTIN). Opcional. */
  gtin: string;
};

/**
 * Separa o termo digitado (ou bipado) para pré-preencher o formulário:
 * só números → é o código; com letras → é o nome. "150*123" vira "123"
 * (o multiplicador não faz parte do código do produto).
 */
export function termoInicial(termo: string): { codigo: string; nome: string } {
  const t = (termo ?? "").trim().replace(/^\s*\d+(?:[.,]\d+)?\s*[*xX×]\s*/, "");
  if (!t) return { codigo: "", nome: "" };
  if (/^\d+$/.test(t)) return { codigo: t, nome: "" };
  return { codigo: "", nome: t };
}

/** Valida os dados. Devolve a mensagem de erro (em português) ou null se está tudo certo. */
export function validarProdutoManual(d: DadosProdutoManual): string | null {
  const codigo = d.codigo.trim();
  const nome = d.nome.trim();
  const unidade = normalizarUnid(d.unidade);
  const grupo = d.grupo.trim();
  if (!codigo) return "Informe o código do produto.";
  if (!/^[A-Za-z0-9][A-Za-z0-9.\-_/]*$/.test(codigo))
    return "Código inválido: use só letras, números, ponto, traço ou barra.";
  const { produtos } = getState();
  if (produtos[codigo]) return `O código ${codigo} já existe (${produtos[codigo]!.nome}).`;
  if (Object.values(produtos).some((p) => p.codigo.toLowerCase() === codigo.toLowerCase()))
    return `O código ${codigo} já existe (confira maiúsculas e minúsculas).`;
  if (!nome) return "Informe o nome do produto.";
  if (!unidade) return "Informe a unidade (ex.: UN, CX, PCT, FD).";
  if (ehKg(unidade))
    return "Unidade KG não entra no estoque: pela regra do app, produtos em KG ficam fora de todas as análises.";
  if (grupo && ehGrupoMaterial(grupo))
    return `O grupo "${grupo}" é de material (98/99, matéria-prima, embalagem ou uso interno): produtos dele ficam fora da análise de estoque.`;
  if (grupo && ehGrupoDescontinuado(grupo))
    return `O grupo "${grupo}" está descontinuado: produtos dele ficam fora da análise de estoque.`;
  if (ehDescontinuado(codigo))
    return `O código ${codigo} está na lista de descontinuados e ficaria fora da análise de estoque.`;
  if (d.preco != null && (!Number.isFinite(d.preco) || d.preco < 0))
    return "Preço inválido: use só números (ex.: 12,50).";
  const gtin = normalizarGtin(d.gtin);
  if (gtin) {
    if (!codigoAceito(gtin)) return "Código de barras inválido: use de 6 a 14 dígitos.";
    const dono = acharGtin(gtin);
    if (dono) return `Esse código de barras já é do produto ${dono.codigo}.`;
  }
  return null;
}

/**
 * Cadastra o produto e grava na base. Devolve o produto criado ou o erro.
 * Depois de cadastrado, bipar o código (ou o código de barras) já acha o
 * produto em todas as telas.
 */
export function cadastrarProdutoManual(
  d: DadosProdutoManual,
): { produto: Product } | { erro: string } {
  const erro = validarProdutoManual(d);
  if (erro) return { erro };
  const codigo = d.codigo.trim();
  const nome = d.nome.trim();
  const unidade = normalizarUnid(d.unidade);
  const grupo = d.grupo.trim();
  const gtin = normalizarGtin(d.gtin);
  const produto: Product = {
    codigo,
    nome,
    unidade,
    categoria: grupo,
    saldo: 0, // o saldo certo vem do Chronos na próxima importação
    minimo: null,
    consumo: null,
    preco: d.preco ?? null,
  };
  const quando = new Date().toISOString();
  const quem = getState().rules.usuario || "Auxiliar de Logística";
  setState((s) => {
    const produtos = { ...s.produtos, [codigo]: produto };
    const precos = { ...s.precos };
    if (produto.preco != null) precos[codigo] = produto.preco;
    let fichas = s.fichas;
    if (gtin) {
      const f = fichas[codigo] ?? {
        codigos: [],
        conversoes: {},
        endereco: "",
        maximo: null,
        observacao: "",
        atualizadoEm: "",
        historico: [],
      };
      fichas = {
        ...fichas,
        [codigo]: {
          ...f,
          codigos: [...f.codigos, { codigo: gtin, unid: "UN", fator: 1 }],
          atualizadoEm: quando,
          historico: [
            ...f.historico,
            { data: quando, usuario: quem, acao: `Código de barras ${gtin} (cadastro manual)` },
          ],
        },
      };
    }
    return { ...s, produtos, precos, fichas };
  });
  return { produto };
}
