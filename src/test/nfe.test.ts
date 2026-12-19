/** Chave da NF-e (bipe da NF de devolução). Rode com: npm test */
import { describe, expect, it } from "vitest";
import { clientePorDocumento, dvChave, lerChaveNFe, patchDestinatario } from "@/lib/nfe";
import { resetAll, setState } from "@/lib/store";

// RN(24) · 12/2026 · CNPJ 12345678000190 · modelo 55 · série 1 · NF 4521 · emissão 1 · código 12345678
const sem = "24" + "2612" + "12345678000190" + "55" + "001" + "000004521" + "1" + "12345678";
const chave = sem + dvChave(sem);

describe("NF de devolução pela chave", () => {
  it("lê nº, série, mês, UF e CNPJ do emitente", () => {
    const r = lerChaveNFe(`NFe ${chave.replace(/(\d{4})/g, "$1 ")}`);
    expect("ok" in r && r.ok).toMatchObject({
      uf: "RN",
      mes: "12/2026",
      cnpj: "12345678000190",
      modelo: "55",
      serie: "1",
      numero: "4521",
    });
  });
  it("recusa chave curta ou com dígito errado", () => {
    expect("erro" in lerChaveNFe("123")).toBe(true);
    const errada = sem + ((dvChave(sem) + 1) % 10);
    expect("erro" in lerChaveNFe(errada)).toBe(true);
  });
  it("acha o cliente pelo CNPJ, mesmo inativo", () => {
    resetAll();
    setState((s) => ({
      ...s,
      cadastros: {
        ...s.cadastros,
        clientes: [
          {
            id: "1",
            codigo: "C02583",
            nome: "SUPERMERCADO SANTA RITA",
            detalhe: "CAICÓ/RN",
            documento: "12345678000190",
            ativo: false,
            criadoEm: "",
            historico: [],
          },
        ],
      },
    }));
    expect(clientePorDocumento("12.345.678/0001-90")?.codigo).toBe("C02583");
  });
});

describe("vendedor do destinatário da nota", () => {
  const loja = {
    id: "1",
    codigo: "C02583",
    nome: "SUPERMERCADO SANTA RITA",
    detalhe: "CAICÓ/RN",
    documento: "12345678000190",
    vendedor: "WEBERTON",
    ativo: true,
    criadoEm: "",
    historico: [],
  };

  it("preenche o vendedor da loja quando ele está vazio (mesmo com cliente já preenchido)", () => {
    expect(
      patchDestinatario(
        { clienteNome: "SUPERMERCADO SANTA RITA", clienteCodigo: "C02583", vendedor: "" },
        loja,
      ),
    ).toEqual({ vendedor: "WEBERTON" });
  });

  it("não troca o vendedor quando ele já está preenchido", () => {
    expect(
      patchDestinatario(
        { clienteNome: "SUPERMERCADO SANTA RITA", clienteCodigo: "C02583", vendedor: "ANA" },
        loja,
      ),
    ).toEqual({ vendedor: "ANA" });
  });

  it("preenche loja, código e vendedor quando ainda não há cliente", () => {
    expect(patchDestinatario({ clienteNome: "", clienteCodigo: "", vendedor: "" }, loja)).toEqual({
      clienteNome: "SUPERMERCADO SANTA RITA",
      clienteCodigo: "C02583",
      vendedor: "WEBERTON",
    });
  });
});
