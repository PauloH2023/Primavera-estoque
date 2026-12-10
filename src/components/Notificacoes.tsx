/**
 * Central de notificações: sino no cabeçalho com os avisos do momento.
 * Clique num aviso para ir direto à tela onde ele se resolve.
 */
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { listarAvisos, type NivelAviso } from "@/lib/avisos";
import { useAppState } from "@/lib/store";

const COR: Record<NivelAviso, string> = {
  critico: "bg-critical",
  atencao: "bg-warning",
  info: "bg-monitor",
};

export function Notificacoes() {
  const s = useAppState();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const avisos = listarAvisos(s);
  const graves = avisos.filter((a) => a.nivel !== "info").length;

  // Fecha ao clicar fora ou apertar Esc
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  return (
    <div ref={caixa} className="relative">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-label={`Notificações: ${avisos.length}`}
        title="Notificações"
        className="relative flex h-10 w-10 items-center justify-center rounded-full border bg-card text-lg transition hover:bg-muted"
      >
        🔔
        {avisos.length > 0 && (
          <span
            className={`mv-entrar absolute -right-1 -top-1 min-w-5 rounded-full px-1 text-center font-mono text-[11px] font-bold text-white ${graves ? "bg-critical" : "bg-monitor"}`}
          >
            {avisos.length}
          </span>
        )}
      </button>

      {aberto && (
        <div className="mv-entrar absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border bg-card shadow-lg">
          <div className="border-b px-4 py-2 text-sm font-semibold text-vinho">Notificações</div>
          {avisos.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Tudo em dia. Nenhum aviso agora. ✅
            </p>
          ) : (
            <ul className="max-h-96 divide-y overflow-y-auto">
              {avisos.map((a) => (
                <li key={a.id}>
                  <Link
                    to={a.rota}
                    onClick={() => setAberto(false)}
                    className="flex gap-3 px-4 py-3 text-left hover:bg-muted"
                  >
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${COR[a.nivel]}`} />
                    <span>
                      <span className="block text-sm font-medium">{a.titulo}</span>
                      <span className="block text-xs text-muted-foreground">{a.detalhe}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
