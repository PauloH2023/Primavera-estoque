import { FileDown, Loader2 } from "lucide-react";
import { useState } from "react";
import { baixarGraficoPdf, type LegendaGrafico } from "@/lib/graficoPdf";
import { Button } from "@/components/ui/button";

/**
 * Botão pequeno de PDF no cabeçalho de um card de gráfico: baixa SÓ aquele
 * gráfico em PDF. `alvo` é o ref do elemento que envolve o gráfico (o <div>
 * do ResponsiveContainer). `arquivo` é o nome do arquivo sem "grafico-" e
 * sem ".pdf" (ex.: "entradas-x-saidas"); se não vier, o nome sai do título.
 * `legenda` desenha a legenda no PDF (a legenda em HTML não faz parte do SVG).
 */
export function BotaoPdfGrafico({
  titulo,
  arquivo,
  alvo,
  legenda,
}: {
  titulo: string;
  arquivo?: string;
  alvo: { readonly current: HTMLElement | null };
  legenda?: LegendaGrafico;
}) {
  const [estado, setEstado] = useState<"pronto" | "gerando" | "erro">("pronto");

  async function baixar() {
    if (estado === "gerando") return;
    setEstado("gerando");
    try {
      await baixarGraficoPdf(titulo, alvo.current, arquivo, legenda);
      setEstado("pronto");
    } catch {
      setEstado("erro");
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        onClick={() => void baixar()}
        disabled={estado === "gerando"}
        title="Baixar este gráfico em PDF"
        aria-label={`Baixar o gráfico ${titulo} em PDF`}
      >
        {estado === "gerando" ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <FileDown className="h-3.5 w-3.5" />
        )}
        {estado === "gerando" ? "Gerando…" : "PDF"}
      </Button>
      {estado === "erro" && (
        <span className="text-xs text-destructive">
          Não consegui gerar o PDF. Tente de novo.
        </span>
      )}
    </span>
  );
}
