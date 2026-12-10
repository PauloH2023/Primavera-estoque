/**
 * ============================================================================
 * Botão "Instalar na área de trabalho"
 * ----------------------------------------------------------------------------
 * Chrome e Edge (Windows) oferecem instalar o site como programa: cria ícone
 * na área de trabalho / menu Iniciar e abre em janela própria, sem barra do
 * navegador e sem internet (graças ao service worker em public/sw.js).
 * - Se o navegador permitir, o botão abre a janela de instalação.
 * - Se não permitir (Firefox, ou já instalado), mostra o passo a passo.
 * - Quando o app já está aberto como programa instalado, o botão some.
 * ============================================================================
 */
import { MonitorDown } from "lucide-react";
import { useEffect, useState } from "react";

type EventoInstalar = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstalarApp() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [instalado, setInstalado] = useState(false);
  const [ajuda, setAjuda] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.("(display-mode: standalone)").matches) setInstalado(true);
    const pegar = (e: Event) => {
      e.preventDefault(); // guarda o convite para usar no nosso botão
      setEvento(e as EventoInstalar);
    };
    const ok = () => {
      setInstalado(true);
      setEvento(null);
    };
    window.addEventListener("beforeinstallprompt", pegar);
    window.addEventListener("appinstalled", ok);
    return () => {
      window.removeEventListener("beforeinstallprompt", pegar);
      window.removeEventListener("appinstalled", ok);
    };
  }, []);

  if (instalado)
    return <div className="mt-2 text-[11px] opacity-70">✅ App instalado neste computador</div>;

  const instalar = async () => {
    if (!evento) return setAjuda((v) => !v);
    await evento.prompt();
    const r = await evento.userChoice;
    if (r.outcome === "accepted") setInstalado(true);
    setEvento(null);
  };

  return (
    <div className="mt-3">
      <button
        onClick={instalar}
        className="mv-troca flex w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary px-3 py-2 text-xs font-bold text-sidebar-primary-foreground hover:opacity-90"
      >
        <MonitorDown className="h-4 w-4" /> Instalar na área de trabalho
      </button>
      {ajuda && (
        <div className="mv-entrar mt-2 rounded-lg bg-black/20 p-2 text-[11px] leading-snug">
          <b>No Chrome ou Edge:</b> clique no ícone de instalar (⊕ ou 🖥️) no fim da barra de
          endereço, ou no menu ⋮ → <i>Instalar Primavera Estoque</i> (no Edge: ⋯ → Aplicativos →
          Instalar).
          <br />O ícone aparece na área de trabalho e o app abre mesmo sem internet.
        </div>
      )}
    </div>
  );
}
