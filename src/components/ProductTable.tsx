import { useMemo, useState } from "react";
import {
  fmt,
  fmtConsumo,
  fmtDias,
  riscoLabel,
  riscoLevel,
  type Analysis,
  type Level,
} from "@/lib/store";
import { LevelBadge } from "./AppShell";

export type Col =
  | "saldo"
  | "minimo"
  | "diferenca"
  | "consumo"
  | "cobertura"
  | "risco"
  | "status"
  | "score"
  | "motivos"
  | "acao";

const HEAD: Record<Col, string> = {
  saldo: "Saldo",
  minimo: "Mínimo",
  diferenca: "Diferença",
  consumo: "Consumo/dia",
  cobertura: "Cobertura (dias)",
  risco: "Risco",
  status: "Status",
  score: "Score",
  motivos: "Motivos",
  acao: "Ação recomendada",
};

export function ProductTable({ rows, cols }: { rows: Analysis[]; cols: Col[] }) {
  const [q, setQ] = useState("");
  const [lvl, setLvl] = useState<Level | "">("");
  const [cat, setCat] = useState("");
  const cats = useMemo(
    () => [...new Set(rows.map((r) => r.categoria).filter(Boolean))].sort(),
    [rows],
  );
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!t || r.codigo.toLowerCase().includes(t) || r.nome.toLowerCase().includes(t)) &&
        (!lvl || r.level === lvl) &&
        (!cat || r.categoria === cat),
    );
  }, [rows, q, lvl, cat]);

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b p-3">
        <input
          className="input flex-1 min-w-60"
          placeholder="🔎 Pesquisar produto ou código..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className="input"
          value={lvl}
          onChange={(e) => setLvl(e.target.value as Level | "")}
        >
          <option value="">Todos os status</option>
          <option value="critico">🔴 Crítico</option>
          <option value="atencao">🟠 Atenção</option>
          <option value="monitorar">🟡 Monitorar</option>
          <option value="normal">🟢 Normal</option>
        </select>
        {cats.length > 0 && (
          <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
        <span className="text-sm text-muted-foreground">
          {filtered.length} de {rows.length}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Código</th>
              <th className="px-3 py-2">Produto</th>
              {cols.map((c) => (
                <th
                  key={c}
                  className={`px-3 py-2 ${["saldo", "minimo", "diferenca", "consumo", "cobertura", "score"].includes(c) ? "text-right" : ""}`}
                >
                  {HEAD[c]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={cols.length + 2}
                  className="px-3 py-8 text-center text-muted-foreground"
                >
                  Nenhum produto nesta lista.
                </td>
              </tr>
            )}
            {filtered.slice(0, 500).map((r) => (
              <tr key={r.codigo} className="border-t hover:bg-muted/50">
                <td className="px-3 py-2 font-mono text-xs">{r.codigo}</td>
                <td className="px-3 py-2">
                  {r.nome}
                  <div className="text-xs text-muted-foreground">{r.categoria}</div>
                </td>
                {cols.map((c) => (
                  <td key={c} className="px-3 py-2 align-top">
                    {cell(r, c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length > 500 && (
          <p className="p-3 text-xs text-muted-foreground">
            Mostrando 500 de {filtered.length}. Use a pesquisa para refinar.
          </p>
        )}
      </div>
    </div>
  );
}

function num(n: number | null, u?: string, d = 2, neg = false) {
  return (
    <div
      className={`text-right font-mono ${neg && n != null && n < 0 ? "text-critical font-semibold" : ""}`}
    >
      {fmt(n, d)}
      {n != null && u ? <span className="ml-1 text-xs text-muted-foreground">{u}</span> : null}
    </div>
  );
}

function texto(v: string, u: string) {
  return (
    <div className="text-right font-mono">
      {v}
      {u ? <span className="ml-1 text-xs text-muted-foreground">{u}</span> : null}
    </div>
  );
}

function cell(r: Analysis, c: Col) {
  switch (c) {
    case "saldo":
      return num(r.saldo, r.unidade, 2, true);
    case "minimo":
      return num(r.minimo, r.unidade);
    case "diferenca":
      return num(r.diferencaMinimo, r.unidade, 2, true);
    case "consumo":
      return texto(fmtConsumo(r.consumo), r.consumo != null ? r.unidade : "");
    case "cobertura":
      return r.cobertura == null ? (
        <div className="text-right text-xs text-muted-foreground">sem consumo</div>
      ) : (
        texto(fmtDias(r.cobertura), "")
      );
    case "risco":
      return <LevelBadge level={riscoLevel[r.risco]} text={riscoLabel[r.risco]} />;
    case "status":
      return <LevelBadge level={r.level} />;
    case "score":
      return <div className="text-right font-mono font-semibold">{r.score}</div>;
    case "motivos":
      return <span className="text-xs">{r.motivos.join(" · ") || "—"}</span>;
    case "acao":
      return <span className="text-xs">{r.acao}</span>;
  }
}
