/**
 * Lista suspensa com busca (padrão do app).
 * Mostra a seta, abre ao clicar/digitar, filtra por nome, código ou detalhe
 * (sem acento, sem maiúscula) e aceita teclado (↑ ↓ Enter Esc).
 * Também aceita texto livre: se o item não estiver cadastrado, é só digitar.
 */
import { ChevronDown } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";

export type OpcaoLista = { valor: string; rotulo: string; detalhe?: string; busca?: string };

const sem = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function ListaBusca({
  value,
  onChange,
  onEscolher,
  opcoes,
  placeholder,
  className = "",
  vazio = "Nada cadastrado — digite ou cadastre em Cadastros auxiliares.",
}: {
  value: string;
  onChange: (texto: string) => void;
  onEscolher?: (o: OpcaoLista) => void;
  opcoes: OpcaoLista[];
  placeholder?: string;
  className?: string;
  vazio?: string;
}) {
  const [aberta, setAberta] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const [filtrar, setFiltrar] = useState(false); // só filtra depois que a pessoa digita
  const id = useId();
  const fechar = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lista = useMemo(() => {
    const q = sem(value.trim());
    const base =
      filtrar && q
        ? opcoes.filter((o) => {
            const texto = sem(`${o.rotulo} ${o.valor} ${o.detalhe ?? ""} ${o.busca ?? ""}`);
            // CNPJ digitado com ou sem pontos: compara só os números
            const dig = q.replace(/\D/g, "");
            return (
              q.split(/\s+/).every((p) => texto.includes(p)) ||
              (dig.length >= 4 && /^[\d./\-\s]+$/.test(q) && texto.replace(/\D/g, "").includes(dig))
            );
          })
        : opcoes;
    return base.slice(0, 60);
  }, [opcoes, value, filtrar]);

  const escolher = (o: OpcaoLista) => {
    onChange(o.valor);
    onEscolher?.(o);
    setAberta(false);
    setFiltrar(false);
  };

  return (
    <div className="relative">
      <input
        className={`input w-full pr-9 ${className}`}
        value={value}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={aberta}
        aria-controls={id}
        autoComplete="off"
        onFocus={() => {
          setAberta(true);
          setAtivo(0);
        }}
        onBlur={() => {
          fechar.current = setTimeout(() => setAberta(false), 120);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setFiltrar(true);
          setAberta(true);
          setAtivo(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setAberta(true);
            setAtivo((a) => Math.min(a + 1, lista.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setAtivo((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && aberta && lista[ativo]) {
            e.preventDefault();
            escolher(lista[ativo]);
          } else if (e.key === "Escape") setAberta(false);
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Abrir lista"
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted-foreground hover:text-foreground"
        onMouseDown={(e) => {
          e.preventDefault();
          setFiltrar(false);
          setAberta((v) => !v);
        }}
      >
        <ChevronDown
          className={`h-4 w-4 transition-transform duration-150 ${aberta ? "rotate-180" : ""}`}
        />
      </button>
      {aberta && (
        <ul
          id={id}
          role="listbox"
          className="mv-entrar absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-xl"
          onMouseDown={(e) => {
            e.preventDefault();
            if (fechar.current) clearTimeout(fechar.current);
          }}
        >
          {lista.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted-foreground">
              {opcoes.length ? "Nenhum resultado — pode digitar assim mesmo." : vazio}
            </li>
          ) : (
            lista.map((o, i) => (
              <li
                key={`${o.valor}-${i}`}
                role="option"
                aria-selected={i === ativo}
                onMouseEnter={() => setAtivo(i)}
                onClick={() => escolher(o)}
                className={`cursor-pointer rounded-md px-3 py-1.5 ${i === ativo ? "bg-muted" : ""}`}
              >
                <div className="truncate">{o.rotulo}</div>
                {o.detalhe && (
                  <div className="truncate font-mono text-[11px] text-muted-foreground">
                    {o.detalhe}
                  </div>
                )}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
