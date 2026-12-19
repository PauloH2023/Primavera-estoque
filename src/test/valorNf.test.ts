import { describe, expect, it } from "vitest";
import { lerValorReais } from "@/components/CampoValorNf";

describe("valor da NF", () => {
  it("aceita os jeitos comuns de digitar", () => {
    expect(lerValorReais("1.234,56")).toBe(1234.56);
    expect(lerValorReais("R$ 89,9")).toBe(89.9);
    expect(lerValorReais("1234.5")).toBe(1234.5);
    expect(lerValorReais("")).toBeUndefined();
  });

  it("entende valor com R$ e milhar, e recusa texto sem número", () => {
    expect(lerValorReais("R$ 1.234,56")).toBe(1234.56);
    expect(lerValorReais("12,50")).toBe(12.5);
    expect(lerValorReais("abc")).toBeUndefined();
  });
});
