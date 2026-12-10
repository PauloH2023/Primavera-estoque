/**
 * ============================================================================
 * Movimento.tsx — peças de animação reutilizáveis (padrão Produtos Primavera)
 * ----------------------------------------------------------------------------
 * Copie junto com src/movimento.css para usar no Primavera Entregas.
 *
 *   <NumeroAnimado valor={17} />        número "conta" até o valor (0 → 17)
 *   const flash = useFlash(valor)       devolve "mv-flash" quando o valor muda
 *   usaMenosMovimento()                 true se o usuário pediu menos animação
 * ============================================================================
 */
import { useEffect, useRef, useState } from "react";

/** O usuário ativou "Reduzir movimento" no sistema? */
export function usaMenosMovimento() {
  return (
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Número que conta do valor anterior até o novo (efeito "placar").
 * Dura ~600 ms com desaceleração no final.
 */
export function NumeroAnimado({
  valor,
  formatar = (n) => n.toLocaleString("pt-BR"),
  duracao = 600,
}: {
  valor: number;
  formatar?: (n: number) => string;
  duracao?: number;
}) {
  const [mostrado, setMostrado] = useState(usaMenosMovimento() ? valor : 0);
  const anterior = useRef(usaMenosMovimento() ? valor : 0);

  useEffect(() => {
    const de = anterior.current;
    anterior.current = valor;
    if (de === valor || usaMenosMovimento()) {
      setMostrado(valor);
      return;
    }
    let raf = 0;
    const inicio = performance.now();
    const passo = (t: number) => {
      const p = Math.min(1, (t - inicio) / duracao);
      const suave = 1 - Math.pow(1 - p, 3); // desacelera no fim
      setMostrado(Math.round(de + (valor - de) * suave));
      if (p < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [valor, duracao]);

  return <>{formatar(mostrado)}</>;
}

/** Devolve a classe "mv-flash" por um instante sempre que `valor` muda. */
export function useFlash(valor: unknown) {
  const [ativo, setAtivo] = useState(false);
  const primeiro = useRef(true);
  useEffect(() => {
    if (primeiro.current) {
      primeiro.current = false;
      return;
    }
    setAtivo(false);
    const a = requestAnimationFrame(() => setAtivo(true));
    const t = setTimeout(() => setAtivo(false), 750);
    return () => {
      cancelAnimationFrame(a);
      clearTimeout(t);
    };
  }, [valor]);
  return ativo ? "mv-flash" : "";
}
