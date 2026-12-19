/**
 * Testes do bloqueio local (src/lib/lock.ts).
 * O PIN nunca é guardado: só o hash com sal. E remover o bloqueio nunca
 * apaga os dados de estoque (outra chave do localStorage).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  CHAVE_BLOQUEIO,
  criarBloqueio,
  gerarSal,
  lerBloqueio,
  pinValido,
  removerBloqueio,
  sha256Hex,
  temBloqueio,
  verificarPin,
} from "@/lib/lock";

/** Chave dos dados de estoque (não pode ser tocada pelo bloqueio). */
const CHAVE_DADOS = "lyra-estoque-v1";

beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

describe("sha256Hex", () => {
  it("passa nos vetores conhecidos", () => {
    expect(sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });
});

describe("pinValido e gerarSal", () => {
  it("só aceita 4 números", () => {
    expect(pinValido("1234")).toBe(true);
    expect(pinValido("123")).toBe(false);
    expect(pinValido("12345")).toBe(false);
    expect(pinValido("abcd")).toBe(false);
    expect(pinValido("12 4")).toBe(false);
  });

  it("gera sal de 16 bytes em hex", () => {
    expect(gerarSal()).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("bloqueio local", () => {
  it("cria o bloqueio guardando só o hash (nunca o PIN)", () => {
    const b = criarBloqueio("1234", "Paulo");
    expect(b.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(b.sal).toMatch(/^[0-9a-f]{32}$/);
    expect(b.nome).toBe("Paulo");
    expect(localStorage.getItem(CHAVE_BLOQUEIO)).not.toContain("1234");
    expect(temBloqueio()).toBe(true);
    expect(lerBloqueio()?.hash).toBe(b.hash);
  });

  it("rejeita PIN inválido", () => {
    expect(() => criarBloqueio("12", "")).toThrow();
    expect(() => criarBloqueio("abcd", "")).toThrow();
    expect(() => criarBloqueio("12345", "")).toThrow();
    expect(temBloqueio()).toBe(false);
  });

  it("aceita o PIN certo e recusa o errado", () => {
    criarBloqueio("1234", "");
    expect(verificarPin("1234")).toEqual({ ok: true });
    const r = verificarPin("0000");
    expect(r.ok).toBe(false);
    if (!r.ok && r.motivo === "pin-errado") expect(r.tentativasRestantes).toBe(4);
    expect(temBloqueio()).toBe(true);
  });

  it("bloqueia por 30s após 5 erros seguidos e libera depois", () => {
    vi.useFakeTimers();
    criarBloqueio("1234", "");
    for (let i = 0; i < 5; i++) verificarPin("0000");
    const travado = verificarPin("1234");
    expect(travado.ok).toBe(false);
    if (!travado.ok) expect(travado.motivo).toBe("bloqueado");
    vi.advanceTimersByTime(31_000);
    expect(verificarPin("1234")).toEqual({ ok: true });
  });

  it("remover o bloqueio NÃO apaga os dados de estoque", () => {
    localStorage.setItem(CHAVE_DADOS, JSON.stringify({ teste: 1 }));
    criarBloqueio("1234", "");
    removerBloqueio();
    expect(temBloqueio()).toBe(false);
    expect(localStorage.getItem(CHAVE_DADOS)).toBe(JSON.stringify({ teste: 1 }));
  });

  it("sal diferente gera hash diferente para o mesmo PIN", () => {
    const a = criarBloqueio("1234", "");
    removerBloqueio();
    const b = criarBloqueio("1234", "");
    expect(a.sal).not.toBe(b.sal);
    expect(a.hash).not.toBe(b.hash);
  });

  it("lerBloqueio devolve null quando não há bloqueio ou está corrompido", () => {
    expect(lerBloqueio()).toBeNull();
    localStorage.setItem(CHAVE_BLOQUEIO, "lixo{");
    expect(lerBloqueio()).toBeNull();
    localStorage.setItem(CHAVE_BLOQUEIO, JSON.stringify({ versao: 1, hash: "curto" }));
    expect(lerBloqueio()).toBeNull();
  });
});
