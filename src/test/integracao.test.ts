/** Testes do acesso à API do Chronos com token que expira. Rode com: npm test */
import { describe, expect, it } from "vitest";
import { lerRespostaLogin, tokenValido } from "@/lib/chronosApi";
import { documentoIntegracao } from "@/lib/integracaoDoc";
import { defaultAuthChronos, defaultChronosApi } from "@/lib/store";

const agora = Date.parse("2026-12-08T12:00:00Z");

describe("Token do Chronos", () => {
  it("usa expires_in (segundos) quando vem na resposta", () => {
    const r = lerRespostaLogin(
      defaultAuthChronos,
      { access_token: "abc", expires_in: 14400 },
      agora,
    );
    expect(r.token).toBe("abc");
    expect(r.expiraEm).toBe("2026-12-08T16:00:00.000Z");
  });

  it("sem validade na resposta, vale 4 horas", () => {
    const a = { ...defaultAuthChronos, caminhoToken: "data.token", caminhoValidade: "" };
    const r = lerRespostaLogin(a, { data: { token: "xyz" } }, agora);
    expect(r.expiraEm).toBe("2026-12-08T16:00:00.000Z");
  });

  it("erro claro quando o token não vem onde esperado", () => {
    expect(() => lerRespostaLogin(defaultAuthChronos, { token: "x" }, agora)).toThrow(
      /access_token/,
    );
  });

  it("renova 5 minutos antes de vencer", () => {
    const a = { ...defaultAuthChronos, tokenAtual: "abc", expiraEm: "2026-12-08T12:10:00Z" };
    expect(tokenValido(a, agora)).toBe(true);
    expect(tokenValido(a, agora + 6 * 60 * 1000)).toBe(false);
  });

  it("documento de integração traz o contrato com token de 4 h", () => {
    const d = documentoIntegracao({
      ...defaultChronosApi,
      auth: { ...defaultAuthChronos, modo: "login" },
    });
    expect(d).toContain("POST /auth/token");
    expect(d).toContain('"expires_in": 14400');
  });
});
