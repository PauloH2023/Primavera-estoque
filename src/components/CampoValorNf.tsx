/** Campo "Valor da NF (R$)": aceita 1234,56 ou 1.234,56 e guarda como número. */
import { useEffect, useState } from "react";

export function lerValorReais(t: string): number | undefined {
  const limpo = t.replace(/[^\d,.]/g, "");
  if (!limpo) return undefined;
  // "1.234,56" → 1234.56 ; "1234.56" → 1234.56
  const n = limpo.includes(",")
    ? Number(limpo.replace(/\./g, "").replace(",", "."))
    : Number(limpo);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : undefined;
}

const mostrar = (v: number | undefined) =>
  v === undefined ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2 });

export function CampoValorNf({
  valor,
  onChange,
}: {
  valor: number | undefined;
  onChange: (v: number | undefined) => void;
}) {
  const [texto, setTexto] = useState(mostrar(valor));
  // quando o valor muda por fora (ex.: XML da nota), atualiza o campo
  useEffect(() => {
    if (lerValorReais(texto) !== valor) setTexto(mostrar(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
        R$
      </span>
      <input
        className="input w-full pl-9 text-right font-mono"
        inputMode="decimal"
        placeholder="0,00"
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          onChange(lerValorReais(e.target.value));
        }}
        onBlur={() => setTexto(mostrar(lerValorReais(texto)))}
      />
    </div>
  );
}
