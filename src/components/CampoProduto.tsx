/**
 * Campo de produto: aceita bipe/código como antes e, ao digitar letras,
 * mostra sugestões pelo NOME (ou código) de todos os produtos importados.
 * "temp" acha tudo que começa ou contém "temp"; acentos e maiúsculas não importam.
 */
import { useMemo, useState, type InputHTMLAttributes, type Ref } from "react";
import { useAppState } from "@/lib/store";
import { buscarPorCodigoBarras, sugerirProdutos } from "@/lib/buscaProduto";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (v: string) => void;
  /** Chamado com o código quando o usuário escolhe uma sugestão. */
  onEscolher?: (codigo: string) => void;
  /** Ref do <input> interno (para devolver o foco ao campo, ex.: depois de
   * digitar a quantidade o cursor volta para bipar o próximo produto). */
  inputRef?: Ref<HTMLInputElement>;
};

export function CampoProduto({
  value,
  onChange,
  onEscolher,
  onKeyDown,
  className,
  inputRef,
  ...resto
}: Props) {
  const { produtos } = useAppState();
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  // Número longo digitado ou bipado: tenta achar o produto pelo código de barras
  const porBarras = useMemo(() => {
    const t = value.trim();
    if (!/^\d{6,}$/.test(t)) return null;
    return buscarPorCodigoBarras(t);
  }, [value]);
  const lista = useMemo(
    () =>
      porBarras
        ? [porBarras.produto]
        : sugerirProdutos(Object.values(produtos), value),
    [produtos, value, porBarras],
  );
  const mostrar = aberto && lista.length > 0;

  const escolher = (codigo: string) => {
    onChange(codigo);
    setAberto(false);
    onEscolher?.(codigo);
  };

  return (
    <div className={`relative max-w-full ${className?.includes("w-full") ? "block w-full" : "inline-block"}`}>
      <input
        ref={inputRef}
        {...resto}
        className={className}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-expanded={mostrar}
        onChange={(e) => {
          onChange(e.target.value);
          setAberto(true);
          setAtivo(0);
        }}
        onBlur={(e) => {
          setTimeout(() => setAberto(false), 150);
          resto.onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (mostrar && e.key === "ArrowDown") {
            e.preventDefault();
            return setAtivo((a) => Math.min(a + 1, lista.length - 1));
          }
          if (mostrar && e.key === "ArrowUp") {
            e.preventDefault();
            return setAtivo((a) => Math.max(a - 1, 0));
          }
          if (e.key === "Escape") return setAberto(false);
          if (mostrar && e.key === "Enter" && lista[ativo]) {
            e.preventDefault();
            return escolher(lista[ativo].codigo);
          }
          onKeyDown?.(e);
        }}
      />
      {mostrar && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 z-50 mt-1 max-h-72 overflow-auto rounded-lg border border-border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
        >
          {lista.map((p, i) => (
            <li
              key={p.codigo}
              role="option"
              aria-selected={i === ativo}
              onMouseDown={(e) => {
                e.preventDefault();
                escolher(p.codigo);
              }}
              onMouseEnter={() => setAtivo(i)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-1.5 ${i === ativo ? "bg-accent text-accent-foreground" : ""}`}
            >
              <span className="min-w-0 truncate">{p.nome}</span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {porBarras ? `${porBarras.embalagem} · ${value.trim()}` : `${p.codigo} · ${p.unidade}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
