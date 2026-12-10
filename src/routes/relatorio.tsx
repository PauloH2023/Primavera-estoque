/**
 * ============================================================================
 * Tela: Relatório Diário
 * ----------------------------------------------------------------------------
 * Três saídas do mesmo relatório:
 *   📋 WhatsApp → copia o texto pronto para colar no grupo
 *   📊 Excel    → planilha com uma aba por lista (críticos, mínimo, ajustes…)
 *   🖨️ PDF      → abre a impressão; escolha "Salvar como PDF" na impressora
 * ============================================================================
 */
import { Check, FileSpreadsheet, MessageCircle, Printer } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import * as XLSX from "xlsx";
import { AppShell, EmptyData, LevelBadge } from "@/components/AppShell";
import {
  dailyReport,
  fmt,
  fmtDate,
  fmtDias,
  fonteLabel,
  useAnalysis,
  useAppState,
  type Analysis,
} from "@/lib/store";

export const Route = createFileRoute("/relatorio")({
  head: () => ({
    meta: [
      { title: "Relatório diário — Primavera Estoque" },
      { name: "description", content: "Resumo diário do estoque para WhatsApp, Excel e PDF." },
    ],
  }),
  component: Relatorio,
});

function Relatorio() {
  const s = useAppState();
  const a = useAnalysis();
  const [copiado, setCopiado] = useState(false);
  if (!a.length)
    return (
      <AppShell title="🧾 Relatório Diário">
        <EmptyData />
      </AppShell>
    );

  const neg = a.filter((x) => x.negativo);
  const zer = a.filter((x) => x.zerado);
  const rup = a.filter((x) => x.risco === "alto" && !x.negativo && !x.zerado);
  const min = a.filter((x) => x.abaixoMinimo);
  const ajPend = s.ajustes.filter((x) => x.status === "pendente" || x.status === "aprovado");
  const pallets = s.pallets.filter((p) => p.status !== "lancado");
  const hoje = new Date().toLocaleDateString("pt-BR");

  const copiar = async () => {
    await navigator.clipboard.writeText(dailyReport(s, a));
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  // Uma aba por lista no Excel
  const excel = () => {
    const prod = (xs: Analysis[]) =>
      xs.map((x) => ({
        Código: x.codigo,
        Produto: x.nome,
        Grupo: x.categoria,
        Unidade: x.unidade,
        Saldo: x.saldo,
        Mínimo: x.minimo ?? "",
        "Consumo/dia": x.consumo != null ? Math.round(x.consumo) : "",
        "Cobertura (dias)": x.cobertura != null ? Math.max(0, Math.floor(x.cobertura)) : "",
        Score: x.score,
        Motivos: x.motivos.join(" · "),
        Ação: x.acao,
      }));
    const wb = XLSX.utils.book_new();
    const resumo = [
      { Indicador: "Data do relatório", Valor: hoje },
      {
        Indicador: "Dados de",
        Valor: `${fmtDate(s.ultimaAtualizacao)} (${s.fonte ? fonteLabel[s.fonte] : "—"})`,
      },
      { Indicador: "Total de produtos", Valor: a.length },
      { Indicador: "Negativos", Valor: neg.length },
      { Indicador: "Zerados", Valor: zer.length },
      { Indicador: "Risco de ruptura", Valor: rup.length },
      { Indicador: "Abaixo do mínimo", Valor: min.length },
      { Indicador: "Ajustes em aberto", Valor: ajPend.length },
      { Indicador: "Pallets não lançados", Valor: pallets.length },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo), "Resumo");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prod(neg)), "Negativos");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prod(zer)), "Zerados");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prod(rup)), "Risco ruptura");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prod(min)), "Abaixo mínimo");
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        ajPend.map((x) => ({
          Código: x.codigo,
          Produto: x.nome,
          Sistema: x.sistema,
          Físico: x.fisico,
          Diferença: x.diferenca,
          Motivo: x.motivo ?? "",
          Status: x.status,
        })),
      ),
      "Ajustes",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        pallets.map((p) => ({
          Etiqueta: p.etiqueta,
          Código: p.codigo,
          Produto: p.nome,
          Quantidade: p.quantidade,
          Lote: p.lote,
          Status: p.status,
        })),
      ),
      "Pallets",
    );
    XLSX.writeFile(wb, `relatorio-estoque-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <AppShell
      title="🧾 Relatório Diário"
      actions={
        <>
          <button className="btn-secondary" onClick={copiar}>
            {copiado ? (
              <>
                <Check className="h-4 w-4" /> Copiado
              </>
            ) : (
              <>
                <MessageCircle className="h-4 w-4" /> Copiar p/ WhatsApp
              </>
            )}
          </button>
          <button className="btn-secondary" onClick={excel}>
            <FileSpreadsheet className="h-4 w-4" /> Baixar Excel
          </button>
          <button className="btn-primary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Imprimir / PDF
          </button>
        </>
      }
    >
      {/* Área impressa */}
      <article className="mx-auto max-w-4xl space-y-6 rounded-xl border bg-card p-8 print:border-0 print:p-0">
        <header className="flex items-end justify-between border-b-4 border-vinho pb-4">
          <div>
            <div className="eyebrow">Produtos Primavera · Estoque</div>
            <h2 className="text-3xl font-bold text-vinho">Relatório diário de estoque</h2>
            <p className="text-sm text-muted-foreground">
              Dados de {fmtDate(s.ultimaAtualizacao)} · {s.fonte ? fonteLabel[s.fonte] : "—"}
            </p>
          </div>
          <div className="text-right font-mono text-lg font-bold">{hoje}</div>
        </header>

        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {[
            ["Produtos", a.length, ""],
            ["Negativos", neg.length, "text-critical"],
            ["Zerados", zer.length, "text-critical"],
            ["Ruptura", rup.length, "text-critical"],
            ["Abaixo mín.", min.length, "text-warning"],
            ["Ajustes", ajPend.length, "text-warning"],
          ].map(([l, n, c]) => (
            <div key={l as string} className="rounded-lg border p-3 text-center">
              <div className="text-[11px] font-semibold uppercase text-muted-foreground">{l}</div>
              <div className={`font-mono text-2xl font-bold ${c}`}>{n}</div>
            </div>
          ))}
        </div>

        <Bloco titulo="🔴 Negativos" itens={neg} />
        <Bloco titulo="⚠️ Zerados" itens={zer} />
        <Bloco titulo="🚨 Risco de ruptura" itens={rup} />
        <Bloco titulo="🟠 Abaixo do mínimo" itens={min} />

        <section>
          <h3 className="mb-2 font-bold text-vinho">🧾 Operação</h3>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            <li>
              Ajustes pendentes de aprovação:{" "}
              <b>{s.ajustes.filter((x) => x.status === "pendente").length}</b>
            </li>
            <li>
              Ajustes aprovados p/ lançar no Chronos:{" "}
              <b>{s.ajustes.filter((x) => x.status === "aprovado").length}</b>
            </li>
            <li>
              Pallets aguardando/recebidos/conferidos: <b>{pallets.length}</b>
            </li>
            <li>
              Inventários em andamento:{" "}
              <b>{s.inventarios.filter((i) => i.etapa !== "finalizado").length}</b>
            </li>
          </ul>
        </section>
        <footer className="border-t pt-3 text-xs text-muted-foreground">
          Gerado pelo Primavera Estoque em {fmtDate(new Date().toISOString())} · {s.rules.usuario}.
          O Chronos é o sistema oficial.
        </footer>
      </article>
    </AppShell>
  );
}

function Bloco({ titulo, itens }: { titulo: string; itens: Analysis[] }) {
  return (
    <section className="break-inside-avoid">
      <h3 className="mb-2 font-bold text-vinho">
        {titulo} ({itens.length})
      </h3>
      {itens.length === 0 ? (
        <p className="text-sm text-ok">Nenhum. ✅</p>
      ) : (
        <table className="w-full text-xs">
          <thead className="bg-muted">
            <tr>
              <th className="th">Código</th>
              <th className="th">Produto</th>
              <th className="th text-right">Saldo</th>
              <th className="th text-right">Cobertura</th>
              <th className="th">Status</th>
            </tr>
          </thead>
          <tbody>
            {itens.slice(0, 30).map((x) => (
              <tr key={x.codigo} className="border-t">
                <td className="px-3 py-1 font-mono">{x.codigo}</td>
                <td className="px-3 py-1">{x.nome}</td>
                <td className="px-3 py-1 text-right font-mono">
                  {fmt(x.saldo, 2)} {x.unidade}
                </td>
                <td className="px-3 py-1 text-right font-mono">
                  {x.cobertura == null ? "—" : `${fmtDias(x.cobertura)} d`}
                </td>
                <td className="px-3 py-1">
                  <LevelBadge level={x.level} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {itens.length > 30 && (
        <p className="mt-1 text-xs text-muted-foreground">+ {itens.length - 30} itens no Excel.</p>
      )}
    </section>
  );
}
