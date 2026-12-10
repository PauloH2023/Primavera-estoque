/**
 * Peças de tela usadas por Avarias e Devoluções (mesmo padrão visual):
 * indicadores, campos, fotos/documentos e cores de situação.
 */
import { Camera } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { lerAnexo, tamanhoTexto } from "@/lib/anexos";
import type { AnexoInfo, StatusOcorrencia } from "@/lib/store";

export const reais = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const ABERTAS: StatusOcorrencia[] = [
  "nova",
  "em_analise",
  "aguardando_logistica",
  "aguardando_comercial",
  "aguardando_financeiro",
  "aguardando_aprovacao",
  "aguardando_destinacao",
];
export const corStatus = (s: StatusOcorrencia) =>
  s === "concluida"
    ? "bg-ok-soft"
    : s === "cancelada"
      ? "bg-muted"
      : s === "nova"
        ? "bg-critical-soft"
        : "bg-warning-soft";

export function Indicador({
  titulo,
  valor,
  onClick,
}: {
  titulo: string;
  valor: string;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className="card p-4 text-left transition enabled:hover:shadow-md"
    >
      <div className="text-xs text-muted-foreground">{titulo}</div>
      <div className="mt-1 text-2xl font-bold text-vinho">{valor}</div>
    </button>
  );
}

export const agoraLocal = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export function Campo({ rot, children }: { rot: string; children: ReactNode }) {
  return (
    <label className="text-sm">
      <span className="text-muted-foreground">{rot}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

/** Seleção de fotos e documentos (no celular, abre a câmera). */
export function EnviarAnexos({
  anexos,
  enviando,
  onAdd,
  onRemove,
}: {
  anexos: AnexoInfo[];
  enviando: boolean;
  onAdd: (f: File[]) => void;
  onRemove?: (id: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input
        ref={ref}
        type="file"
        multiple
        accept="image/*,application/pdf,.xlsx,.xls,.doc,.docx"
        className="hidden"
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])];
          if (fs.length) onAdd(fs);
          e.target.value = "";
        }}
      />
      <button className="btn-secondary" disabled={enviando} onClick={() => ref.current?.click()}>
        {enviando ? (
          "Guardando…"
        ) : (
          <>
            <Camera className="h-4 w-4" /> Adicionar fotos ou documentos
          </>
        )}
      </button>
      <p className="mt-1 text-xs text-muted-foreground">
        As fotos são reduzidas para economizar espaço e ficam guardadas neste computador.
      </p>
      <Galeria anexos={anexos} onRemove={onRemove} />
    </div>
  );
}

/** Miniaturas das fotos e lista de documentos (abre ao clicar). */
export function Galeria({
  anexos,
  onRemove,
}: {
  anexos: AnexoInfo[];
  onRemove?: ((id: string) => void) | undefined;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    let vivo = true;
    const criadas: string[] = [];
    void Promise.all(
      anexos.map(async (a) => {
        const b = await lerAnexo(a.id).catch(() => undefined);
        if (!b) return null;
        const u = URL.createObjectURL(b);
        criadas.push(u);
        return [a.id, u] as const;
      }),
    ).then(
      (pares) =>
        vivo &&
        setUrls(Object.fromEntries(pares.filter((p): p is readonly [string, string] => !!p))),
    );
    return () => {
      vivo = false;
      criadas.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [anexos]);
  if (!anexos.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-3">
      {anexos.map((a) => (
        <div key={a.id} className="w-28 text-center text-[10px]">
          <a
            href={urls[a.id]}
            target="_blank"
            rel="noreferrer"
            className="block h-24 w-28 overflow-hidden rounded border bg-muted"
          >
            {a.tipo.startsWith("image/") && urls[a.id] ? (
              <img src={urls[a.id]} alt={a.nome} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-2xl">📄</span>
            )}
          </a>
          <div className="truncate" title={a.nome}>
            {a.nome}
          </div>
          <div className="text-muted-foreground">{tamanhoTexto(a.tamanho)}</div>
          {onRemove && (
            <button
              className="text-muted-foreground hover:text-critical"
              onClick={() => onRemove(a.id)}
            >
              remover
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
