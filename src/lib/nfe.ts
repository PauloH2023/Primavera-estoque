/**
 * Chave de acesso da NF-e (44 números do código de barras do DANFE).
 * Sem consultar a SEFAZ, a chave já traz: UF, ano/mês de emissão, CNPJ de quem
 * emitiu, modelo, série e número da nota. Os produtos vêm do XML da nota.
 */
import { getState, type ItemAux } from "./store";

export type ChaveNFe = {
  chave: string;
  uf: string;
  mes: string; // MM/AAAA
  cnpj: string; // emitente
  modelo: string; // 55 = NF-e, 65 = NFC-e
  serie: string;
  numero: string;
};

const UF: Record<string, string> = {
  "11": "RO",
  "12": "AC",
  "13": "AM",
  "14": "RR",
  "15": "PA",
  "16": "AP",
  "17": "TO",
  "21": "MA",
  "22": "PI",
  "23": "CE",
  "24": "RN",
  "25": "PB",
  "26": "PE",
  "27": "AL",
  "28": "SE",
  "29": "BA",
  "31": "MG",
  "32": "ES",
  "33": "RJ",
  "35": "SP",
  "41": "PR",
  "42": "SC",
  "43": "RS",
  "50": "MS",
  "51": "MT",
  "52": "GO",
  "53": "DF",
};

/** Dígito verificador (módulo 11, pesos 2 a 9). */
export function dvChave(c43: string) {
  let soma = 0;
  let peso = 2;
  for (let i = c43.length - 1; i >= 0; i--) {
    soma += Number(c43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}

/** Lê o que foi bipado/digitado. Devolve null + motivo se não for uma chave válida. */
export function lerChaveNFe(texto: string): { ok: ChaveNFe } | { erro: string } {
  const c = texto.replace(/\D/g, "");
  if (c.length !== 44)
    return {
      erro: `A chave da NF tem 44 números (li ${c.length}). Bipe o código de barras do DANFE.`,
    };
  if (dvChave(c.slice(0, 43)) !== Number(c[43]))
    return { erro: "Chave inválida (dígito verificador não confere). Bipe de novo." };
  return {
    ok: {
      chave: c,
      uf: UF[c.slice(0, 2)] ?? c.slice(0, 2),
      mes: `${c.slice(4, 6)}/20${c.slice(2, 4)}`,
      cnpj: c.slice(6, 20),
      modelo: c.slice(20, 22),
      serie: String(Number(c.slice(22, 25))),
      numero: String(Number(c.slice(25, 34))),
    },
  };
}

export const formatarCnpj = (c: string) =>
  c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : c;

/** Cliente com esse CNPJ/CPF na base (ativo ou inativo). */
export function clientePorDocumento(doc: string): ItemAux | null {
  const d = doc.replace(/\D/g, "");
  if (!d) return null;
  return getState().cadastros.clientes.find((c) => c.documento === d) ?? null;
}

/**
 * Destinatário da nota (a loja que comprou): preenche loja e vendedor.
 * Se o cliente já está preenchido (veio da chave, pelo emitente), só completa
 * o vendedor quando ele está vazio — o vendedor do destinatário é o que vale.
 * Só funciona se a base de clientes tiver o vendedor daquele CNPJ (a aba
 * GERAL completa os que faltam na base).
 */
export function patchDestinatario(
  x: { clienteNome: string; clienteCodigo: string; vendedor: string },
  dest: ItemAux,
): { clienteNome?: string; clienteCodigo?: string; vendedor: string } {
  if (x.clienteNome) return { vendedor: x.vendedor || dest.vendedor || "" };
  return {
    clienteNome: dest.nome,
    clienteCodigo: dest.codigo,
    vendedor: x.vendedor || dest.vendedor || "",
  };
}
