/**
 * Datas comemorativas (Brasil) para a saudação do Painel.
 * Cada data tem uma janela de dias em que o desenho aparece, com contagem
 * regressiva até o dia. Fora das janelas aparece o desenho padrão (flor Primavera).
 * Datas móveis (Carnaval, Páscoa, Dia das Mães, Dia dos Pais) são calculadas sozinhas.
 */
export type Ocasiao =
  | "natal"
  | "anoNovo"
  | "carnaval"
  | "pascoa"
  | "maes"
  | "saoJoao"
  | "pais"
  | "independencia"
  | "criancas"
  | "padrao";

const dia = (a: number, m: number, d: number) => new Date(a, m - 1, d);
const semHora = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const diasEntre = (de: Date, ate: Date) =>
  Math.round((semHora(ate).getTime() - semHora(de).getTime()) / 864e5);

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const d2 = ((h + l - 7 * m + 114) % 31) + 1;
  return dia(ano, mes, d2);
}

/** N-ésimo domingo do mês (ex.: 2º domingo de maio = Dia das Mães). */
export function enesimoDomingo(ano: number, mes: number, n: number) {
  const primeiro = dia(ano, mes, 1);
  const ate = (7 - primeiro.getDay()) % 7;
  return dia(ano, mes, 1 + ate + 7 * (n - 1));
}

type Evento = { id: Ocasiao; nome: string; data: Date; antes: number; depois: number };

function eventos(ano: number): Evento[] {
  const p = pascoa(ano);
  const carnaval = new Date(p.getFullYear(), p.getMonth(), p.getDate() - 47); // terça de Carnaval
  return [
    { id: "anoNovo", nome: "Ano Novo", data: dia(ano, 1, 1), antes: 0, depois: 6 },
    { id: "carnaval", nome: "Carnaval", data: carnaval, antes: 10, depois: 1 },
    { id: "pascoa", nome: "Páscoa", data: p, antes: 10, depois: 0 },
    { id: "maes", nome: "Dia das Mães", data: enesimoDomingo(ano, 5, 2), antes: 7, depois: 0 },
    { id: "saoJoao", nome: "São João", data: dia(ano, 6, 24), antes: 23, depois: 5 },
    { id: "pais", nome: "Dia dos Pais", data: enesimoDomingo(ano, 8, 2), antes: 7, depois: 0 },
    { id: "independencia", nome: "Independência", data: dia(ano, 9, 7), antes: 6, depois: 0 },
    { id: "criancas", nome: "Dia das Crianças", data: dia(ano, 10, 12), antes: 7, depois: 0 },
    { id: "natal", nome: "Natal", data: dia(ano, 12, 25), antes: 24, depois: 0 },
    { id: "anoNovo", nome: "Ano Novo", data: dia(ano + 1, 1, 1), antes: 6, depois: 0 },
  ];
}

/** Qual desenho mostrar hoje e o texto da contagem. */
export function ocasiaoDe(hoje: Date): { id: Ocasiao; nome: string; texto: string } {
  for (const e of eventos(hoje.getFullYear())) {
    const falta = diasEntre(hoje, e.data);
    if (falta > e.antes || falta < -e.depois) continue;
    const texto =
      falta > 1
        ? `Faltam ${falta} dias para ${e.id === "natal" || e.id === "anoNovo" || e.id === "carnaval" || e.id === "saoJoao" ? "o" : e.id === "pascoa" || e.id === "independencia" ? "a" : "o"} ${e.nome}`
        : falta === 1
          ? `Amanhã é ${e.nome}!`
          : falta === 0
            ? e.id === "natal"
              ? "Feliz Natal!"
              : e.id === "anoNovo"
                ? "Feliz Ano Novo!"
                : `Hoje é ${e.nome}!`
            : e.id === "anoNovo"
              ? `Feliz ${e.data.getFullYear()}!`
              : `Bom ${e.nome}!`;
    return { id: e.id, nome: e.nome, texto };
  }
  return { id: "padrao", nome: "", texto: "Bom trabalho hoje" };
}

/** Bom dia / Boa tarde / Boa noite. */
export const saudacaoDoHorario = (h: number) =>
  h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";

/** Frases curtas do dia (escritas para o app; troca uma por dia). */
export const FRASES = [
  "Pequenas melhorias todo dia fazem um estoque confiável.",
  "Contar certo hoje evita correria amanhã.",
  "Estoque organizado é venda garantida.",
  "Cada registro bem feito é uma dúvida a menos no fim do mês.",
  "O que é medido, melhora.",
  "Antecipar a falta vale mais que correr atrás dela.",
  "Conferir é cuidar do trabalho de toda a equipe.",
  "Um dia de cada vez, um pallet de cada vez.",
  "Dado em dia, decisão segura.",
  "Ordem no estoque, tranquilidade na operação.",
];
export const fraseDoDia = (d: Date) => {
  const n = Math.floor(semHora(d).getTime() / 864e5);
  return FRASES[((n % FRASES.length) + FRASES.length) % FRASES.length]!;
};
