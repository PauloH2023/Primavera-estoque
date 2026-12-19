import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Saudacao } from "@/components/Saudacao";
import { GraficoAvariasDevolucoes } from "@/components/GraficosOcorrencias";
import { recebimentosPorDia } from "@/lib/recebimento";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Boxes,
  Check,
  CircleCheck,
  FileText,
  GitCompareArrows,
  MessageCircle,
  MinusCircle,
  PackageX,
  RefreshCw,
  TrendingDown,
  type LucideIcon,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { atividadesDoMes } from "@/lib/registro";
import {
  acuracidade,
  divergencias,
  entradasSaidas,
  evolucaoEstoque,
  rupturaUN,
  situacaoUN,
  type Gravidade,
} from "@/lib/painel";
import { NumeroAnimado } from "@/components/Movimento";
import { BotaoPdfGrafico } from "@/components/BotaoPdfGrafico";
import { AppShell, EmptyData, LevelBadge, levelClass } from "@/components/AppShell";
import {
  dailyReport,
  fmt,
  levelEmoji,
  levelLabel,
  resumoRecebimento,
  useAnalysis,
  useAppState,
  type Level,
} from "@/lib/store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Painel Executivo — Primavera Stock Management" },
      {
        name: "description",
        content:
          "Central de monitoramento do estoque: negativos, zerados, mínimo, cobertura e risco de ruptura.",
      },
      { property: "og:title", content: "PRIMAVERA Estoque — Central de Controle" },
      { property: "og:description", content: "Saiba em 30 segundos como está o seu estoque." },
    ],
  }),
  component: Dashboard,
});

/** Faixa com as pendências operacionais do dia (mesmo estilo da "faixa de comando" do Entregas). */
function Operacao() {
  const s = useAppState();
  const cards: {
    label: string;
    n: number;
    to: "/ajustes" | "/producao" | "/inventario" | "/conferencia";
  }[] = [
    {
      label: "Ajustes p/ aprovar",
      n: s.ajustes.filter((a) => a.status === "pendente").length,
      to: "/ajustes",
    },
    {
      label: "Lançar no Chronos",
      n:
        s.ajustes.filter((a) => a.status === "aprovado").length +
        resumoRecebimento(s).fichasALancar +
        s.pallets.filter((p) => p.status === "conferido").length,
      to: "/ajustes",
    },
    {
      label: "Pallets em contagem",
      n: resumoRecebimento(s).palletsEmContagem,
      to: "/producao",
    },
    {
      label: "Inventários abertos",
      n: s.inventarios.filter((i) => i.etapa !== "finalizado").length,
      to: "/inventario",
    },
  ];
  return (
    <div className="mv-cascata grid gap-3 rounded-xl bg-gradient-to-br from-vinho to-[#3a0814] p-4 text-white shadow-lg sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((c) => (
        <Link
          key={c.label}
          to={c.to}
          className="mv-elevar rounded-lg bg-white/10 px-4 py-3 transition hover:bg-white/20"
        >
          <div className="text-[11px] font-bold uppercase tracking-[0.15em] text-ambar">
            {c.label}
          </div>
          <div className="font-mono text-3xl font-bold">
            <NumeroAnimado valor={c.n} formatar={(n) => String(n).padStart(2, "0")} />
          </div>
        </Link>
      ))}
    </div>
  );
}

/** Relógio do painel (atualiza a cada 30 s). */
function useAgora() {
  const [agora, setAgora] = useState<Date | null>(null);
  useEffect(() => {
    setAgora(new Date());
    const t = setInterval(() => setAgora(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return agora;
}

type Destino = "/estoque" | "/negativos" | "/zerados" | "/minimo" | "/ajustes" | "/cobertura";

function Indicador({
  icone: Icone,
  rotulo,
  valor,
  extra,
  to,
  tom,
}: {
  icone: LucideIcon;
  rotulo: string;
  valor: number;
  extra: string;
  to: Destino;
  tom: "neutro" | "ok" | "atencao" | "critico";
}) {
  const cor = {
    neutro: "text-foreground bg-muted",
    ok: "text-ok bg-ok-soft",
    atencao: "text-warning bg-warning-soft",
    critico: "text-critical bg-critical-soft",
  }[tom];
  return (
    <Link
      to={to}
      className="card mv-elevar group flex flex-col gap-3 p-4 shadow-sm transition-colors hover:border-primary/50"
    >
      <div className="flex items-center justify-between">
        <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${cor}`}>
          <Icone className="h-[18px] w-[18px]" strokeWidth={2} />
        </span>
        <ArrowRight className="h-4 w-4 -translate-x-1 text-muted-foreground opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
      </div>
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {rotulo}
        </div>
        <div
          className={`mt-1 font-mono text-3xl font-bold ${tom === "critico" ? "text-critical" : tom === "atencao" ? "text-warning" : ""}`}
        >
          <NumeroAnimado valor={valor} />
        </div>
        <div className="mt-1 text-xs text-muted-foreground">{extra}</div>
      </div>
    </Link>
  );
}

function Painel({
  titulo,
  sub,
  children,
  acao,
  className = "",
}: {
  titulo: string;
  sub?: string;
  children: ReactNode;
  acao?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card flex flex-col shadow-sm ${className}`}>
      <div className="card-head">
        <div>
          <h2 className="font-semibold">{titulo}</h2>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
        {acao}
      </div>
      <div className="flex-1 p-4">{children}</div>
    </section>
  );
}

const SemDados = ({ texto }: { texto: string }) => (
  <div className="flex min-h-40 items-center justify-center rounded-lg border border-dashed px-6 text-center text-sm text-muted-foreground">
    {texto}
  </div>
);

const eixo = { fontSize: 11, fill: "var(--muted-foreground)" };
const dica = {
  contentStyle: {
    background: "var(--popover)",
    border: "1px solid var(--border)",
    borderRadius: 10,
    color: "var(--popover-foreground)",
    fontSize: 12,
  },
  cursor: { fill: "var(--muted)", opacity: 0.4 },
};
const num = (v: unknown) => Number(v).toLocaleString("pt-BR");

// Animação dos gráficos: crescem/desenham suavemente ao abrir o painel
const animacao = {
  isAnimationActive: true,
  animationDuration: 1300,
  animationEasing: "ease-out" as const,
};

const corGravidade: Record<Gravidade, string> = {
  critico: "var(--neon-vermelho)",
  atencao: "var(--neon-ambar)",
};
const neonGravidade: Record<Gravidade, string> = {
  critico: "neon-vermelho",
  atencao: "neon-ambar",
};
const corSituacao = {
  negativos: "var(--neon-vermelho)",
  zerados: "var(--neon-ambar)",
  minimo: "var(--neon-azul)",
} as const;
const neonSituacao = {
  negativos: "neon-vermelho",
  zerados: "neon-ambar",
  minimo: "neon-azul",
} as const;

/** Legenda em linguagem simples, embaixo de cada gráfico. */
function Legenda({ itens, nota }: { itens: { cor: string; texto: string }[]; nota?: string }) {
  return (
    <div className="mt-3 space-y-1 border-t pt-3 text-xs text-muted-foreground">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {itens.map((i) => (
          <span key={i.texto} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: i.cor, boxShadow: `0 0 3px ${i.cor}` }}
            />
            {i.texto}
          </span>
        ))}
      </div>
      {nota && <p className="text-[11px] opacity-80">{nota}</p>}
    </div>
  );
}

function Dashboard() {
  const s = useAppState();
  const a = useAnalysis();
  const agora = useAgora();
  const [copied, setCopied] = useState(false);
  const has = a.length > 0;

  const evolucao = useMemo(() => evolucaoEstoque(s), [s]);
  const fluxo = useMemo(() => entradasSaidas(s), [s]);
  const ruptura = useMemo(() => rupturaUN(a, s.rules.cobertura), [a, s.rules.cobertura]);
  const situacao = useMemo(() => situacaoUN(a), [a]);
  const emFalta = situacao.filter((x) => x.chave !== "minimo").reduce((t, x) => t + x.produtos, 0);
  const navegar = useNavigate();
  const recebidos = useMemo(() => recebimentosPorDia(s.recebimentos ?? []), [s.recebimentos]);

  // Refs dos gráficos (o botão de PDF de cada card aponta para o seu).
  const refFluxo = useRef<HTMLDivElement>(null);
  const refEvolucao = useRef<HTMLDivElement>(null);
  const refRuptura = useRef<HTMLDivElement>(null);
  const refSituacao = useRef<HTMLDivElement>(null);
  const refRecebidos = useRef<HTMLDivElement>(null);

  // Legendas dos gráficos: as mesmas que aparecem embaixo de cada um, e que
  // vão junto no PDF (a legenda em HTML não faz parte do SVG do gráfico).
  const legendaFluxo = [
    { cor: "var(--neon-verde)", texto: "Entradas: unidades que chegaram ao estoque" },
    { cor: "var(--neon-vermelho)", texto: "Saídas: unidades que saíram (vendas, ajustes)" },
  ];
  const legendaEvolucao = [
    { cor: "var(--neon-azul)", texto: "Unidades em estoque (escala da esquerda)" },
    { cor: "var(--neon-ambar)", texto: "Produtos zerados (escala da direita)" },
  ];
  const legendaRuptura = [
    {
      cor: corGravidade.critico,
      texto: `Crítico: acaba em até ${s.rules.cobertura.critico} dias`,
    },
    {
      cor: corGravidade.atencao,
      texto: `Atenção: acaba em até ${s.rules.cobertura.atencao} dias`,
    },
  ];
  const legendaSituacao = [
    { cor: corSituacao.negativos, texto: "Negativos: saldo abaixo de zero (corrigir no Cronos)" },
    { cor: corSituacao.zerados, texto: "Zerados: sem nenhuma unidade" },
    { cor: corSituacao.minimo, texto: "Abaixo do mínimo: tem estoque, mas menos que o mínimo" },
  ];
  const legendaRecebidos = [
    { cor: "var(--neon-azul)", texto: "Pallets recebidos no dia (escala da esquerda)" },
    { cor: "var(--neon-verde)", texto: "Unidades recebidas no dia (escala da direita)" },
  ];
  const acc = useMemo(() => acuracidade(s), [s]);
  const div = useMemo(() => divergencias(s, a), [s, a]);
  const recentes = useMemo(() => {
    if (!agora) return [];
    const mes = agora.toISOString().slice(0, 7);
    return atividadesDoMes(s, mes)
      .filter((x) => x.situacao !== "cancelado")
      .sort((x, y) => y.data.localeCompare(x.data))
      .slice(0, 6);
  }, [s, agora]);

  const total = a.length;
  const disponiveis = a.filter((x) => x.saldo > 0).length;
  const zerados = a.filter((x) => x.zerado).length;
  const negativos = a.filter((x) => x.negativo).length;
  const abaixo = a.filter((x) => x.abaixoMinimo).length;
  const semMinimo = a.filter((x) => x.minimo == null).length;
  const categorias = new Set(a.map((x) => x.categoria).filter(Boolean)).size;
  const pct = (n: number) => (total ? `${((n / total) * 100).toFixed(1).replace(".", ",")}%` : "—");
  const counts = (["critico", "atencao", "monitorar", "normal"] as Level[]).map((l) => ({
    l,
    n: a.filter((x) => x.level === l).length,
  }));
  const top = a.filter((x) => x.level === "critico" || x.level === "atencao").slice(0, 6);

  const copy = async () => {
    await navigator.clipboard.writeText(dailyReport(s, a));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <AppShell
      title="Painel Executivo de Controle de Estoque"
      actions={
        <>
          {has && (
            <button className="btn-secondary" onClick={copy}>
              {copied ? (
                <>
                  <Check className="h-4 w-4" /> Copiado
                </>
              ) : (
                <>
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </>
              )}
            </button>
          )}
          {has && (
            <Link to="/relatorio" className="btn-secondary">
              <FileText className="h-4 w-4" /> PDF/Excel
            </Link>
          )}
          <Link to="/importar" className="btn-primary">
            <RefreshCw className="h-4 w-4" /> Atualizar estoque
          </Link>
        </>
      }
    >
      <Saudacao nome={s.rules.usuario} />

      {!has ? (
        <EmptyData />
      ) : (
        <div className="space-y-6">
          {/* 1. Indicadores */}
          <div className="mv-cascata grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            <Indicador
              icone={Boxes}
              rotulo="Produtos cadastrados"
              valor={total}
              extra={`${categorias} categoria(s)`}
              to="/estoque"
              tom="neutro"
            />
            <Indicador
              icone={CircleCheck}
              rotulo="Com estoque disponível"
              valor={disponiveis}
              extra={`${pct(disponiveis)} do total`}
              to="/estoque"
              tom="ok"
            />
            <Indicador
              icone={PackageX}
              rotulo="Estoque zerado"
              valor={zerados}
              extra={zerados ? `${pct(zerados)} do total` : "Nenhum produto zerado"}
              to="/zerados"
              tom={zerados ? "atencao" : "ok"}
            />
            <Indicador
              icone={MinusCircle}
              rotulo="Estoque negativo"
              valor={negativos}
              extra={negativos ? "Corrigir no Cronos" : "Nenhum negativo"}
              to="/negativos"
              tom={negativos ? "critico" : "ok"}
            />
            <Indicador
              icone={TrendingDown}
              rotulo="Abaixo do mínimo"
              valor={abaixo}
              extra={semMinimo ? `${semMinimo} sem mínimo definido` : "Todos com mínimo"}
              to="/minimo"
              tom={abaixo ? "atencao" : "ok"}
            />
            <Indicador
              icone={GitCompareArrows}
              rotulo="Divergências"
              valor={div.total}
              extra={
                div.total
                  ? [
                      div.produtos && `${div.produtos} produto(s) com divergência`,
                      div.ajustes && `${div.ajustes} ajuste(s)`,
                      div.devolucoes && `${div.devolucoes} devolução(ões)`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "Nada em aberto"
              }
              to="/ajustes"
              tom={div.total ? "critico" : "ok"}
            />
          </div>

          {/* Pendências de operação (atalhos) */}
          <Operacao />

          {/* 2. Análise gráfica — gráficos neon, só produtos vendidos em UN */}
          <div className="grid gap-6 xl:grid-cols-2">
            <Painel
              titulo="Entradas × saídas"
              sub="Quanto entrou e quanto saiu entre uma atualização e a seguinte"
              acao={
                <BotaoPdfGrafico
                  titulo="Entradas × saídas"
                  arquivo="entradas-x-saidas"
                  alvo={refFluxo}
                  legenda={legendaFluxo}
                />
              }
            >
              {fluxo.length === 0 ? (
                <SemDados texto="Aparece a partir da 2ª atualização do estoque." />
              ) : (
                <div className="grafico-neon" ref={refFluxo}>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={fluxo} margin={{ left: -10, right: 8, top: 8 }}>
                      <CartesianGrid
                        stroke="var(--border)"
                        strokeDasharray="3 6"
                        vertical={false}
                      />
                      <XAxis dataKey="data" tick={eixo} axisLine={false} tickLine={false} />
                      <YAxis tick={eixo} axisLine={false} tickLine={false} tickFormatter={num} />
                      <Tooltip {...dica} formatter={(v) => `${num(v)} un.`} />
                      <Bar
                        dataKey="entradas"
                        name="Entradas"
                        fill="var(--neon-verde)"
                        className="neon-verde"
                        radius={[6, 6, 0, 0]}
                        {...animacao}
                      />
                      <Bar
                        dataKey="saidas"
                        name="Saídas"
                        fill="var(--neon-vermelho)"
                        className="neon-vermelho"
                        radius={[6, 6, 0, 0]}
                        {...animacao}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              <Legenda itens={legendaFluxo} />
            </Painel>
            <Painel
              titulo="Evolução do estoque"
              sub="Como o estoque mudou a cada atualização"
              acao={
                <BotaoPdfGrafico
                  titulo="Evolução do estoque"
                  arquivo="evolucao-do-estoque"
                  alvo={refEvolucao}
                  legenda={legendaEvolucao}
                />
              }
            >
              {evolucao.length < 2 ? (
                <SemDados texto="Aparece a partir da 2ª atualização do estoque." />
              ) : (
                <div className="grafico-neon" ref={refEvolucao}>
                  <ResponsiveContainer width="100%" height={240}>
                    <LineChart data={evolucao} margin={{ left: -10, right: 8, top: 8 }}>
                      <CartesianGrid
                        stroke="var(--border)"
                        strokeDasharray="3 6"
                        vertical={false}
                      />
                      <XAxis dataKey="data" tick={eixo} axisLine={false} tickLine={false} />
                      <YAxis
                        yAxisId="u"
                        tick={eixo}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={num}
                      />
                      <YAxis
                        yAxisId="z"
                        orientation="right"
                        tick={eixo}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip {...dica} formatter={(v) => num(v)} />
                      <Line
                        yAxisId="u"
                        type="monotone"
                        dataKey="unidades"
                        name="Unidades em estoque"
                        stroke="var(--neon-azul)"
                        className="neon-azul"
                        strokeWidth={3}
                        dot={false}
                        activeDot={{ r: 5 }}
                        {...animacao}
                      />
                      <Line
                        yAxisId="z"
                        type="monotone"
                        dataKey="zerados"
                        name="Produtos zerados"
                        stroke="var(--neon-ambar)"
                        className="neon-ambar"
                        strokeWidth={2.5}
                        dot={false}
                        activeDot={{ r: 5 }}
                        {...animacao}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              <Legenda itens={legendaEvolucao} />
            </Painel>
          </div>

          <div className="grid items-start gap-6 xl:grid-cols-3">
            <Painel
              titulo="Produtos críticos e com risco de ruptura"
              sub="Quantos dias o estoque aguenta com a venda média — só produtos em UN"
              className="xl:col-span-2"
              acao={
                <span className="flex items-center gap-2">
                  <BotaoPdfGrafico
                    titulo="Produtos críticos e com risco de ruptura"
                    arquivo="produtos-criticos-e-com-risco-de-ruptura"
                    alvo={refRuptura}
                    legenda={legendaRuptura}
                  />
                  <Link to="/cobertura" className="text-sm text-primary hover:underline">
                    Ver cobertura →
                  </Link>
                </span>
              }
            >
              {emFalta > 0 && (
                <Link
                  to="/zerados"
                  className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-critical/40 bg-critical-soft px-3 py-2 text-sm transition-colors hover:border-critical"
                >
                  <span>
                    <b className="font-mono text-critical">{emFalta}</b> produto(s) em UN já{" "}
                    <b>em falta</b> (sem estoque)
                  </span>
                  <span className="text-xs text-critical">Ver lista →</span>
                </Link>
              )}
              {ruptura.length === 0 ? (
                <SemDados texto="Nenhum produto com estoque perto de acabar. ✅" />
              ) : (
                <div className="grafico-neon" ref={refRuptura}>
                  <ResponsiveContainer width="100%" height={Math.max(180, ruptura.length * 34)}>
                    <BarChart data={ruptura} layout="vertical" margin={{ left: 8, right: 110 }}>
                      <CartesianGrid
                        stroke="var(--border)"
                        strokeDasharray="3 6"
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={eixo}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                        unit=" d"
                      />
                      <YAxis
                        type="category"
                        dataKey="produto"
                        width={230}
                        tick={eixo}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        {...dica}
                        formatter={(_v, _n, item) => {
                          const r = item.payload as (typeof ruptura)[number];
                          return [
                            `${r.dias < 1 ? "menos de 1" : r.dias} dia(s) de estoque`,
                            `Cód. ${r.codigo}`,
                          ];
                        }}
                      />
                      <Bar
                        dataKey="barra"
                        name="Dias de estoque"
                        radius={[0, 6, 6, 0]}
                        {...animacao}
                      >
                        {ruptura.map((r) => (
                          <Cell
                            key={r.codigo}
                            fill={corGravidade[r.gravidade]}
                            className={neonGravidade[r.gravidade]}
                          />
                        ))}
                        <LabelList
                          dataKey="dias"
                          content={(pr) => {
                            const { x, y, width, height, value } = pr as {
                              x: number;
                              y: number;
                              width: number;
                              height: number;
                              value: number;
                            };
                            return (
                              <text
                                x={Number(x) + Number(width) + 8}
                                y={Number(y) + Number(height) / 2}
                                dominantBaseline="middle"
                                fontSize={11}
                                fontWeight={700}
                                fill="var(--foreground)"
                              >
                                {value < 1
                                  ? "menos de 1 dia"
                                  : `${value} dia${value === 1 ? "" : "s"}`}
                              </text>
                            );
                          }}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              <Legenda
                itens={legendaRuptura}
                nota="Cada barra = quantos dias o estoque ainda aguenta, vendendo a média de hoje (contando para baixo). Produtos sem venda registrada não entram; os que já acabaram aparecem no aviso vermelho acima."
              />
            </Painel>
            <div className="space-y-6">
              <Painel
                titulo="Situação do estoque"
                sub="Só produtos em UN · clique para ver a lista"
                acao={
                  <BotaoPdfGrafico
                    titulo="Situação do estoque"
                    arquivo="situacao-do-estoque"
                    alvo={refSituacao}
                    legenda={legendaSituacao}
                  />
                }
              >
                <div className="grafico-neon" ref={refSituacao}>
                  <ResponsiveContainer width="100%" height={170}>
                    <BarChart data={situacao} margin={{ left: -18, right: 8, top: 18 }}>
                      <CartesianGrid
                        stroke="var(--border)"
                        strokeDasharray="3 6"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="nome"
                        tick={eixo}
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                      />
                      <YAxis tick={eixo} axisLine={false} tickLine={false} allowDecimals={false} />
                      <Tooltip {...dica} formatter={(v) => `${num(v)} produto(s)`} />
                      <Bar
                        dataKey="produtos"
                        name="Produtos"
                        radius={[6, 6, 0, 0]}
                        className="cursor-pointer"
                        onClick={(d: { chave?: string }) => {
                          const para =
                            d.chave === "negativos"
                              ? "/negativos"
                              : d.chave === "zerados"
                                ? "/zerados"
                                : "/minimo";
                          void navegar({ to: para });
                        }}
                        {...animacao}
                      >
                        {situacao.map((x) => (
                          <Cell
                            key={x.chave}
                            fill={corSituacao[x.chave]}
                            className={neonSituacao[x.chave]}
                          />
                        ))}
                        <LabelList
                          dataKey="produtos"
                          position="top"
                          style={{ fontSize: 12, fill: "var(--foreground)", fontWeight: 700 }}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <Legenda itens={legendaSituacao} />
              </Painel>
              <Painel titulo="Saúde do estoque" sub="Acuracidade, giro e cobertura">
                <div className="space-y-3">
                  {counts.map(({ l, n }) => (
                    <div key={l}>
                      <div className="flex justify-between text-sm">
                        <span>
                          {levelEmoji[l]} {levelLabel[l]}
                        </span>
                        <span className="font-mono font-semibold">
                          <NumeroAnimado valor={n} />
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className={`mv-barra h-full rounded-full ${levelClass[l]} bar`}
                          style={{ width: `${(n / total) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 border-t pt-4 text-sm">
                  <div>
                    <div className="text-xs text-muted-foreground">Acuracidade</div>
                    <div className="font-mono text-xl font-bold">
                      {acc ? `${acc.percentual.toFixed(1).replace(".", ",")}%` : "—"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {acc
                        ? `${acc.certos} de ${acc.contados} itens contados`
                        : "após o 1º inventário"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Cobertura</div>
                    <div className="font-mono text-xl font-bold">
                      {a.some((x) => x.cobertura != null)
                        ? `${a.filter((x) => x.risco === "alto").length}`
                        : "—"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {a.some((x) => x.cobertura != null)
                        ? "produtos com risco alto de ruptura"
                        : "falta consumo médio diário"}
                    </div>
                  </div>
                </div>
              </Painel>
            </div>
          </div>

          {/* Recebimentos da produção (fichas de recebimento) */}
          <Painel
            titulo="Recebimentos da produção"
            sub="Pallets e unidades recebidos por dia (fichas finalizadas) — últimos 14 dias"
            acao={
              <span className="flex items-center gap-2">
                <BotaoPdfGrafico
                  titulo="Recebimentos da produção"
                  arquivo="recebimentos-da-producao"
                  alvo={refRecebidos}
                  legenda={legendaRecebidos}
                />
                <Link to="/producao" className="text-sm text-primary hover:underline">
                  Abrir recebimento →
                </Link>
              </span>
            }
          >
            {recebidos.every((d) => d.fichas === 0) ? (
              <SemDados texto="Nenhuma ficha de recebimento finalizada nos últimos 14 dias." />
            ) : (
              <div className="grafico-neon" ref={refRecebidos}>
                <ResponsiveContainer width="100%" height={230}>
                  <ComposedChart
                    data={recebidos}
                    margin={{ left: -10, right: 8, top: 16 }}
                    onClick={() => void navegar({ to: "/producao" })}
                    className="cursor-pointer"
                  >
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
                    <XAxis dataKey="dia" tick={eixo} axisLine={false} tickLine={false} />
                    <YAxis
                      yAxisId="p"
                      tick={eixo}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <YAxis
                      yAxisId="u"
                      orientation="right"
                      tick={eixo}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={num}
                    />
                    <Tooltip
                      {...dica}
                      formatter={(v, n) => [
                        n === "Pallets" ? `${num(v)} pallet(s)` : `${num(v)} un.`,
                        n,
                      ]}
                    />
                    <Bar
                      yAxisId="p"
                      dataKey="pallets"
                      name="Pallets"
                      fill="var(--neon-azul)"
                      className="neon-azul"
                      radius={[6, 6, 0, 0]}
                      {...animacao}
                    >
                      <LabelList
                        dataKey="pallets"
                        position="top"
                        formatter={(v: unknown) => (Number(v) ? String(v) : "")}
                        style={{ fontSize: 11, fill: "var(--foreground)", fontWeight: 700 }}
                      />
                    </Bar>
                    <Line
                      yAxisId="u"
                      type="monotone"
                      dataKey="unidades"
                      name="Unidades"
                      stroke="var(--neon-verde)"
                      className="neon-verde"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                      {...animacao}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
            <Legenda
              itens={legendaRecebidos}
              nota={`No período: ${num(recebidos.reduce((t, d) => t + d.pallets, 0))} pallet(s) e ${num(recebidos.reduce((t, d) => t + d.unidades, 0))} unidades em ${recebidos.reduce((t, d) => t + d.fichas, 0)} ficha(s).`}
            />
          </Painel>

          {/* 3. Operação */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Painel
              titulo="Alertas críticos"
              sub="Produtos que pedem ação hoje"
              className="lg:col-span-2"
              acao={
                <Link to="/prioridades" className="text-sm text-primary hover:underline">
                  Central de alertas →
                </Link>
              }
            >
              <ul className="mv-cascata -m-4 divide-y">
                {top.length === 0 && (
                  <li className="p-4 text-sm text-muted-foreground">
                    Nenhum produto fora dos parâmetros. ✅
                  </li>
                )}
                {top.map((x) => (
                  <li key={x.codigo} className="flex items-center gap-3 px-4 py-3">
                    <LevelBadge level={x.level} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {x.nome}{" "}
                        <span className="font-mono text-xs text-muted-foreground">{x.codigo}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">{x.motivos.join(" · ")}</div>
                    </div>
                    <div className="text-right font-mono text-sm">
                      {fmt(x.saldo, 2)} {x.unidade}
                    </div>
                  </li>
                ))}
              </ul>
            </Painel>
            <Painel
              titulo="Atividades recentes"
              sub="Do Registro do Mês"
              acao={
                <Link to="/registro" className="text-sm text-primary hover:underline">
                  Ver mês →
                </Link>
              }
            >
              {recentes.length === 0 ? (
                <SemDados texto="Nenhuma atividade registrada neste mês." />
              ) : (
                <ol className="space-y-3">
                  {recentes.map((r) => (
                    <li key={r.id} className="flex gap-3 text-sm">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {r.tipo}
                          {r.produto && ` · ${r.produto}`}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(r.data).toLocaleString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {r.documento && ` · ${r.documento}`}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Painel>
          </div>
        </div>
      )}
      <GraficoAvariasDevolucoes ocorrencias={s.ocorrencias ?? []} />
    </AppShell>
  );
}
