/**
 * ============================================================================
 * Bloqueio local do Primavera Estoque (trava de tela, SEM servidor).
 * ----------------------------------------------------------------------------
 * Na primeira vez, a pessoa cria um PIN de 4 números. Depois, o app só abre
 * com o PIN. O PIN NUNCA é guardado: fica só o hash (SHA-256 com sal) neste
 * navegador, numa chave separada dos dados de estoque.
 *
 * Limite honesto: a trava impede abrir o app na tela, mas NÃO protege os
 * dados de quem tem acesso a este computador ou navegador. Login de verdade,
 * por pessoa, só com servidor (fora do escopo: o app é 100% offline).
 *
 * "Esqueci o PIN" remove SÓ o bloqueio. Os dados de estoque (chave
 * lyra-estoque-v1) nunca são tocados aqui — nem na remoção.
 * ============================================================================
 */

/** Chave do bloqueio no localStorage (separada da chave dos dados). */
export const CHAVE_BLOQUEIO = "primavera-estoque-bloqueio-v1";

/** O PIN tem sempre 4 números. */
export const TAMANHO_PIN = 4;

/** Erros seguidos até travar a tentativa por um tempo. */
export const MAX_ERROS_SEGUIDOS = 5;

/** Tempo de espera (segundos) depois de errar o PIN 5 vezes seguidas. */
export const SEGUNDOS_BLOQUEIO = 30;

export type Bloqueio = {
  versao: 1;
  /** Nome da pessoa (opcional, só para saudar na tela). */
  nome: string;
  /** Sal aleatório (hex, 16 bytes): o mesmo PIN dá hash diferente. */
  sal: string;
  /** SHA-256 de "sal:PIN" (hex, 64 caracteres). */
  hash: string;
  /** Quando o bloqueio foi criado (ISO). */
  criadoEm: string;
  /** Erros seguidos desde o último acerto. */
  errosSeguidos: number;
  /** Até quando (ms desde 1970) as tentativas ficam travadas; 0 = livre. */
  bloqueadoAte: number;
};

export type ResultadoVerificacao =
  | { ok: true }
  | { ok: false; motivo: "sem-bloqueio" }
  | { ok: false; motivo: "pin-errado"; tentativasRestantes: number }
  | { ok: false; motivo: "bloqueado"; segundosRestantes: number };

/* ------------------------------------------------------------------ */
/* SHA-256 puro (sem WebCrypto): funciona em qualquer navegador e nos  */
/* testes. Verificado com os vetores conhecidos em lock.test.ts.       */
/* ------------------------------------------------------------------ */
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
  0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
  0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
  0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
  0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
  0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
];

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/** SHA-256 do texto, em hexadecimal minúsculo (64 caracteres). */
export function sha256Hex(texto: string): string {
  const bytes = new TextEncoder().encode(texto);
  const total = (((bytes.length + 9 + 63) >> 6) << 6);
  const dados = new Uint8Array(total);
  dados.set(bytes);
  dados[bytes.length] = 0x80;
  const vista = new DataView(dados.buffer);
  const bits = bytes.length * 8;
  vista.setUint32(total - 8, Math.floor(bits / 4294967296));
  vista.setUint32(total - 4, bits >>> 0);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Array<number>(64);

  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = vista.getUint32(off + i * 4);
    // Índices i-16..i-2 sempre existem aqui (i vai de 16 a 63).
    for (let i = 16; i < 64; i++) {
      const s0 = (rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3)) | 0;
      const s1 = (rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10)) | 0;
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let i = 0; i < 64; i++) {
      const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) | 0;
      const ch = ((e & f) ^ (~e & g)) | 0;
      const t1 = (h + s1 + ch + K256[i]! + w[i]!) | 0;
      const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) | 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) | 0;
      const t2 = (s0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => (x >>> 0).toString(16).padStart(8, "0"))
    .join("");
}

/* ------------------------------------------------------------------ */
/* Leitura e gravação (sempre com proteção: sem localStorage, sem erro) */
/* ------------------------------------------------------------------ */
function lerLocal(chave: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function gravarLocal(chave: string, valor: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(chave, valor);
  } catch {
    /* sem espaço: o bloqueio só não fica lembrado */
  }
}

function apagarLocal(chave: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(chave);
  } catch {
    /* nada a fazer */
  }
}

/** O PIN vale quando tem exatamente 4 números. */
export function pinValido(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/** Sal aleatório (hex, 16 bytes). */
export function gerarSal(): string {
  try {
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    /* cai para o plano B abaixo */
  }
  let sal = "";
  for (let i = 0; i < 16; i++) {
    sal += Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, "0");
  }
  return sal;
}

/** Lê o bloqueio salvo (null quando não existe ou está corrompido). */
export function lerBloqueio(): Bloqueio | null {
  const raw = lerLocal(CHAVE_BLOQUEIO);
  if (!raw) return null;
  try {
    const b = JSON.parse(raw) as Partial<Bloqueio>;
    if (b.versao !== 1 || typeof b.hash !== "string" || !/^[0-9a-f]{64}$/.test(b.hash)) {
      return null;
    }
    if (typeof b.sal !== "string" || !/^[0-9a-f]{32}$/.test(b.sal)) return null;
    return {
      versao: 1,
      nome: typeof b.nome === "string" ? b.nome : "",
      sal: b.sal,
      hash: b.hash,
      criadoEm: typeof b.criadoEm === "string" ? b.criadoEm : "",
      errosSeguidos: typeof b.errosSeguidos === "number" ? b.errosSeguidos : 0,
      bloqueadoAte: typeof b.bloqueadoAte === "number" ? b.bloqueadoAte : 0,
    };
  } catch {
    return null;
  }
}

function gravarBloqueio(b: Bloqueio): void {
  gravarLocal(CHAVE_BLOQUEIO, JSON.stringify(b));
}

/** Já existe um bloqueio neste computador? */
export function temBloqueio(): boolean {
  return lerBloqueio() !== null;
}

/**
 * Cria o bloqueio com o PIN e o nome da pessoa. Guarda só o hash com sal —
 * o PIN nunca é salvo. Lança erro quando o PIN não tem 4 números.
 */
export function criarBloqueio(pin: string, nome: string): Bloqueio {
  if (!pinValido(pin)) {
    throw new Error("O PIN precisa ter 4 números.");
  }
  const sal = gerarSal();
  const b: Bloqueio = {
    versao: 1,
    nome: nome.trim(),
    sal,
    hash: sha256Hex(`${sal}:${pin}`),
    criadoEm: new Date().toISOString(),
    errosSeguidos: 0,
    bloqueadoAte: 0,
  };
  gravarBloqueio(b);
  return b;
}

/**
 * Confere o PIN. Acertou: zera os erros e libera. Errou: conta o erro e,
 * depois de 5 erros seguidos, trava as tentativas por 30 segundos.
 */
export function verificarPin(pin: string): ResultadoVerificacao {
  const b = lerBloqueio();
  if (!b) return { ok: false, motivo: "sem-bloqueio" };
  const agora = Date.now();
  if (b.bloqueadoAte > agora) {
    return {
      ok: false,
      motivo: "bloqueado",
      segundosRestantes: Math.ceil((b.bloqueadoAte - agora) / 1000),
    };
  }
  if (sha256Hex(`${b.sal}:${pin}`) === b.hash) {
    gravarBloqueio({ ...b, errosSeguidos: 0, bloqueadoAte: 0 });
    return { ok: true };
  }
  const erros = b.errosSeguidos + 1;
  if (erros >= MAX_ERROS_SEGUIDOS) {
    gravarBloqueio({ ...b, errosSeguidos: 0, bloqueadoAte: agora + SEGUNDOS_BLOQUEIO * 1000 });
    return { ok: false, motivo: "bloqueado", segundosRestantes: SEGUNDOS_BLOQUEIO };
  }
  gravarBloqueio({ ...b, errosSeguidos: erros });
  return { ok: false, motivo: "pin-errado", tentativasRestantes: MAX_ERROS_SEGUIDOS - erros };
}

/**
 * Remove SÓ o bloqueio deste computador. Os dados de estoque (outra chave
 * do localStorage) nunca são tocados aqui — nem na remoção.
 */
export function removerBloqueio(): void {
  apagarLocal(CHAVE_BLOQUEIO);
}
