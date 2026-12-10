/**
 * Tema do app: "escuro" (Dark Premium, padrão) ou "claro".
 * A escolha fica lembrada neste navegador. O script SCRIPT_TEMA roda antes da
 * tela aparecer, para não piscar o tema errado ao abrir o app.
 */
export type Tema = "escuro" | "claro";
export const CHAVE_TEMA = "primavera-tema";

export function lerTema(): Tema {
  try {
    return localStorage.getItem(CHAVE_TEMA) === "claro" ? "claro" : "escuro";
  } catch {
    return "escuro";
  }
}

export function aplicarTema(t: Tema) {
  const html = document.documentElement;
  html.classList.toggle("dark", t === "escuro");
  html.style.colorScheme = t === "escuro" ? "dark" : "light";
  try {
    localStorage.setItem(CHAVE_TEMA, t);
  } catch {
    /* sem espaço: só não lembra */
  }
}

/** Troca o tema e devolve o novo. */
export function alternarTema(): Tema {
  const novo: Tema = lerTema() === "escuro" ? "claro" : "escuro";
  aplicarTema(novo);
  return novo;
}

export const SCRIPT_TEMA = `try{if(localStorage.getItem("${CHAVE_TEMA}")==="claro"){document.documentElement.classList.remove("dark");document.documentElement.style.colorScheme="light"}}catch(e){}`;
