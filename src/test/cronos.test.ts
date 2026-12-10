/** API do Cronos: configuração pronta, login por endereço e páginas. Rode com: npm test */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buscarEstoqueChronos, configCronos, rotaDaPagina } from "@/lib/chronosApi";
import { hostPermitido } from "@/lib/cronosProxy";
import { defaultChronosApi, resetAll } from "@/lib/store";

describe("API do Cronos", () => {
  beforeEach(() => resetAll());
  afterEach(() => vi.unstubAllGlobals());

  it("configuração pronta não traz credenciais e usa o padrão do manual", () => {
    const c = configCronos(defaultChronosApi);
    expect(c.baseUrl).toBe("https://edi.apicronos.com.br/api/v1");
    expect(c.auth).toMatchObject({
      formato: "query",
      campoUsuario: "client_id",
      usuario: "",
      senha: "",
    });
    expect(c.campos.saldo).toBe("estoqueAtual");
    expect(rotaDaPagina(c.rotaEstoque, 2, 900)).toBe("/produto/paginado?page=2&pageSize=500");
  });

  it("intermediário só aceita o endereço oficial", () => {
    expect(hostPermitido("https://edi.apicronos.com.br/api/v1/auth")).toBe(true);
    expect(hostPermitido("https://exemplo.com/x")).toBe(false);
    expect(hostPermitido("http://edi.apicronos.com.br/api")).toBe(false);
  });

  it("faz login no endereço e percorre as páginas até o 404", async () => {
    const urls: string[] = [];
    const produtos = (de: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        codigo: String(de + i),
        descricao: `P${de + i}`,
        estoqueAtual: i,
        unidade: "UN",
        nomegrupo: "CONDIMENTOS",
      }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        urls.push(`${init.method} ${url}`);
        if (url.includes("/auth?")) return new Response(JSON.stringify({ token: "jwt" }));
        expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer jwt");
        if (url.includes("page=1")) return new Response(JSON.stringify(produtos(1, 2)));
        if (url.includes("page=2")) return new Response(JSON.stringify(produtos(3, 2)));
        return new Response("", { status: 404 });
      }),
    );
    const cfg = {
      ...configCronos(defaultChronosApi),
      intermediario: false,
      tamanhoPagina: 2,
      auth: { ...configCronos(defaultChronosApi).auth, usuario: "id", senha: "seg" },
    };
    const { parsed } = await buscarEstoqueChronos(cfg);
    expect(parsed.rows).toHaveLength(4);
    expect(urls[0]).toBe(
      "POST https://edi.apicronos.com.br/api/v1/auth?client_id=id&secret_id=seg",
    );
    expect(urls.at(-1)).toContain("page=3");
  });
});
