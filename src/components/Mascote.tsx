/**
 * ============================================================================
 * Mascote Primavera (nome provisório, até a marca definir o nome oficial)
 * ----------------------------------------------------------------------------
 * Kit portátil: copie para o Primavera Entregas
 *   - src/components/Mascote.tsx          (este arquivo)
 *   - public/mascote/mascote-primavera.png (corpo inteiro, fundo transparente)
 *   - public/mascote/mascote-avatar.png    (só o rosto, para balões)
 *   - as classes mv-flutuar/mv-pular/mv-acenar/mv-balao do movimento.css
 *
 * Uso:
 *   <Mascote fala="Olá! Envie os relatórios." />                 corpo inteiro + balão
 *   <Mascote variante="avatar" humor="comemorar" fala="Tudo confere!" />
 *   <Mascote variante="avatar" humor="pensando" fala="Lendo…" compacto />
 *
 * Para trocar o nome em todo o app, mude só NOME_MASCOTE abaixo.
 * VOZ: já está preparada (função falar), mas DESLIGADA. Para ligar no futuro,
 * mude VOZ_ATIVA para true. Usa a voz do próprio Windows/celular (sem internet
 * e sem custo); a qualidade depende das vozes em português instaladas.
 * ============================================================================
 */
import { useEffect, useState, type ReactNode } from "react";

export const NOME_MASCOTE = "Mascote Primavera";
export const VOZ_ATIVA = false;

export type Humor = "ola" | "comemorar" | "pensando" | "alerta";

// Movimento de cada humor (classes do movimento.css)
const MOVIMENTO: Record<Humor, string> = {
  ola: "mv-acenar",
  comemorar: "mv-pular",
  pensando: "mv-flutuar",
  alerta: "mv-acenar",
};
// Cores do balão por humor. As variáveis têm "plano B" para funcionar nos dois apps:
// Estoque usa --ok/--critical/--ambar; Entregas usa --success/--destructive/--secondary.
const COR: Record<Humor, string> = {
  ola: "var(--primary)",
  comemorar: "var(--ok, var(--success))",
  pensando: "var(--ambar, var(--secondary))",
  alerta: "var(--critical, var(--destructive))",
};
const estiloBalao = (h: Humor) => ({
  borderColor: `color-mix(in oklch, ${COR[h]} 45%, transparent)`,
  backgroundColor: h === "ola" ? "var(--card)" : `color-mix(in oklch, ${COR[h]} 12%, var(--card))`,
});
const BORDA_AVATAR = {
  borderColor: "var(--ambar, var(--secondary))",
  backgroundColor: "color-mix(in oklch, var(--ambar, var(--secondary)) 25%, var(--card))",
};

/** Fala o texto em voz alta (desligado até VOZ_ATIVA = true). */
export function falar(texto: string) {
  if (!VOZ_ATIVA || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const limpo = texto.replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, "").replace(/\*/g, "");
  const u = new SpeechSynthesisUtterance(limpo);
  u.lang = "pt-BR";
  u.rate = 1.05;
  const voz = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("pt"));
  if (voz) u.voice = voz;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

export function Mascote({
  fala,
  humor = "ola",
  variante = "inteiro",
  compacto = false,
  fechavel = false,
  children,
  className = "",
}: {
  fala?: ReactNode;
  humor?: Humor;
  variante?: "inteiro" | "avatar";
  compacto?: boolean;
  fechavel?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const [aberto, setAberto] = useState(true);
  const [mexer, setMexer] = useState(0); // clicar no mascote repete o movimento

  useEffect(() => {
    if (typeof fala === "string") falar(fala);
  }, [fala]);

  if (!aberto) return null;
  const avatar = variante === "avatar";
  const tamanho = avatar ? (compacto ? "h-10 w-10" : "h-16 w-16") : compacto ? "h-40" : "h-64";

  return (
    <div className={`flex items-end gap-3 ${className}`}>
      <button
        key={mexer}
        type="button"
        onClick={() => setMexer((n) => n + 1)}
        title={NOME_MASCOTE}
        aria-label={NOME_MASCOTE}
        className={`shrink-0 ${MOVIMENTO[humor]}`}
      >
        {avatar ? (
          <span
            className={`block overflow-hidden rounded-full border-2 ${tamanho}`}
            style={BORDA_AVATAR}
          >
            <img
              src="/mascote/mascote-avatar.png"
              alt=""
              className="h-full w-full object-cover object-top"
            />
          </span>
        ) : (
          <img
            src="/mascote/mascote-primavera.png"
            alt={NOME_MASCOTE}
            className={`${tamanho} w-auto drop-shadow-md`}
          />
        )}
      </button>
      {(fala || children) && (
        <div
          className={`mv-balao relative mb-2 max-w-xl rounded-2xl border-2 px-4 py-3 text-sm shadow-sm ${compacto ? "py-2 text-xs" : ""}`}
          style={estiloBalao(humor)}
        >
          {/* ponta do balão apontando para o mascote */}
          <span
            className="absolute -left-2 bottom-4 h-3 w-3 rotate-45 border-b-2 border-l-2"
            style={estiloBalao(humor)}
          />
          {!compacto && (
            <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-primary">
              {NOME_MASCOTE}
            </div>
          )}
          <div className="relative">{fala}</div>
          {children}
          {fechavel && (
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="absolute right-2 top-1.5 text-xs text-muted-foreground hover:text-foreground"
              aria-label="Fechar"
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}
