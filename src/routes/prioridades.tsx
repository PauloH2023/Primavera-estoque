import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell, EmptyData, LevelBadge } from "@/components/AppShell";
import { fmt, useAnalysis, useAppState, type Analysis, type Level } from "@/lib/store";

export const Route = createFileRoute("/prioridades")({
  head: () => ({
    meta: [
      { title: "Minhas prioridades — PRIMAVERA Estoque" },
      { name: "description", content: "O que preciso fazer hoje no estoque." },
      { property: "og:title", content: "Minhas prioridades — PRIMAVERA Estoque" },
      { property: "og:description", content: "Tarefas do dia organizadas por prioridade." },
    ],
  }),
  component: Prioridades,
});

function Group({ title, level, items }: { title: string; level: Level; items: Analysis[] }) {
  return (
    <section className="rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        <LevelBadge level={level} text={String(items.length)} />
      </div>
      <ul className="mv-cascata divide-y">
        {items.length === 0 && (
          <li className="px-4 py-4 text-sm text-muted-foreground">Nada aqui. ✅</li>
        )}
        {items.slice(0, 50).map((a) => (
          <li key={a.codigo} className="px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <span className="font-mono text-xs text-muted-foreground">{a.codigo}</span>{" "}
                <span className="font-medium">{a.nome}</span>
              </div>
              <span className="font-mono text-sm">
                {fmt(a.saldo, 2)} {a.unidade}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">{a.motivos.join(" · ")}</div>
            <div className="mt-1 text-xs">➜ {a.acao}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Pendências dos módulos operacionais (ajustes, pallets, inventário, conferência). */
function Operacao() {
  const s = useAppState();
  const itens: {
    n: number;
    texto: string;
    to: "/ajustes" | "/producao" | "/inventario" | "/conferencia";
  }[] = [
    {
      n: s.ajustes.filter((a) => a.status === "pendente").length,
      texto: "ajuste(s) aguardando motivo e aprovação",
      to: "/ajustes",
    },
    {
      n: s.ajustes.filter((a) => a.status === "aprovado").length,
      texto: "ajuste(s) aprovados para lançar no Chronos",
      to: "/ajustes",
    },
    {
      n: (s.recebimentos ?? []).filter((f) => f.status === "aberta").length,
      texto: "ficha de recebimento em contagem",
      to: "/producao",
    },
    {
      n: (s.recebimentos ?? []).filter((f) => f.status === "finalizada").length,
      texto: "ficha(s) de recebimento para lançar no Cronos",
      to: "/producao",
    },
    {
      n: s.pallets.filter((p) => p.status === "aguardando").length,
      texto: "pallet(s) da produção aguardando recebimento",
      to: "/producao",
    },
    {
      n: s.pallets.filter((p) => p.status === "recebido").length,
      texto: "pallet(s) recebidos aguardando conferência",
      to: "/producao",
    },
    {
      n: s.pallets.filter((p) => p.status === "conferido").length,
      texto: "pallet(s) conferidos para lançar no Chronos",
      to: "/producao",
    },
    {
      n: s.inventarios.filter((i) => i.etapa !== "finalizado").length,
      texto: "inventário(s) em andamento",
      to: "/inventario",
    },
    {
      n: s.conferencias.filter((c) => c.status === "aberta").length,
      texto: "conferência aberta para finalizar",
      to: "/conferencia",
    },
  ];
  const pend = itens.filter((x) => x.n > 0);
  return (
    <section className="rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="font-semibold">🔵 OPERAÇÃO — conferências, ajustes e produção</h2>
        <LevelBadge
          level={pend.length ? "atencao" : "normal"}
          text={String(pend.reduce((t, x) => t + x.n, 0))}
        />
      </div>
      <ul className="mv-cascata divide-y">
        {pend.length === 0 && (
          <li className="px-4 py-4 text-sm text-muted-foreground">
            Nenhuma pendência operacional. ✅
          </li>
        )}
        {pend.map((x) => (
          <li key={x.texto}>
            <Link to={x.to} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted">
              <span className="font-mono text-lg font-bold text-primary">{x.n}</span>
              {x.texto}
              <span className="ml-auto text-muted-foreground">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Prioridades() {
  const s = useAppState();
  const a = useAnalysis();
  if (!Object.keys(s.produtos).length)
    return (
      <AppShell title="🚨 Minhas Prioridades">
        <EmptyData />
      </AppShell>
    );
  return (
    <AppShell title="🚨 Minhas Prioridades — o que preciso fazer hoje?">
      <div className="grid gap-6 lg:grid-cols-2">
        <Group
          title="🔴 FAZER AGORA — negativos e zerados"
          level="critico"
          items={a.filter((x) => x.negativo || x.zerado)}
        />
        <Group
          title="🟠 RISCO DE RUPTURA"
          level="atencao"
          items={a.filter((x) => !x.negativo && !x.zerado && x.risco === "alto")}
        />
        <Group
          title="🟡 MONITORAR — abaixo do mínimo ou cobertura baixa"
          level="monitorar"
          items={a.filter(
            (x) =>
              !x.negativo &&
              !x.zerado &&
              x.risco !== "alto" &&
              (x.abaixoMinimo ||
                x.coberturaNivel === "atencao" ||
                x.coberturaNivel === "monitorar"),
          )}
        />
        <Operacao />
      </div>
    </AppShell>
  );
}
