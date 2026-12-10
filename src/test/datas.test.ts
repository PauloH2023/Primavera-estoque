/** Datas comemorativas da saudação. Rode com: npm test */
import { describe, expect, it } from "vitest";
import { enesimoDomingo, ocasiaoDe, pascoa, saudacaoDoHorario } from "@/lib/datas";

const d = (s: string) => new Date(`${s}T12:00:00`);
const ymd = (x: Date) => `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`;

describe("Datas comemorativas", () => {
  it("calcula as datas móveis", () => {
    expect(ymd(pascoa(2027))).toBe("2027-3-28");
    expect(ymd(pascoa(2026))).toBe("2026-4-5");
    expect(ymd(enesimoDomingo(2026, 5, 2))).toBe("2026-5-10"); // Dia das Mães
    expect(ymd(enesimoDomingo(2026, 8, 2))).toBe("2026-8-9"); // Dia dos Pais
  });
  it("escolhe o desenho e o texto do dia", () => {
    expect(ocasiaoDe(d("2026-12-09"))).toMatchObject({
      id: "natal",
      texto: "Faltam 16 dias para o Natal",
    });
    expect(ocasiaoDe(d("2026-12-25")).texto).toBe("Feliz Natal!");
    expect(ocasiaoDe(d("2026-12-28"))).toMatchObject({
      id: "anoNovo",
      texto: "Faltam 4 dias para o Ano Novo",
    });
    expect(ocasiaoDe(d("2027-01-03")).texto).toBe("Feliz 2027!");
    expect(ocasiaoDe(d("2027-02-05")).id).toBe("carnaval");
    expect(ocasiaoDe(d("2027-03-25")).texto).toBe("Faltam 3 dias para a Páscoa");
    expect(ocasiaoDe(d("2026-06-10")).id).toBe("saoJoao");
    expect(ocasiaoDe(d("2026-10-12")).texto).toBe("Hoje é Dia das Crianças!");
    expect(ocasiaoDe(d("2026-03-03")).id).toBe("padrao");
  });
  it("saudação pelo horário", () => {
    expect([saudacaoDoHorario(8), saudacaoDoHorario(13), saudacaoDoHorario(20)]).toEqual([
      "Bom dia",
      "Boa tarde",
      "Boa noite",
    ]);
  });
});
