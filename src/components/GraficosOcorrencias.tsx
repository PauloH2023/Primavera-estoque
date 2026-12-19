/**
 * Gráficos de Avarias e Devoluções.
 * Todos os números vêm das ocorrências registradas neste computador; quando o
 * período está vazio, a tela avisa em vez de desenhar um gráfico fictício.
 */
import { useMemo, useRef, useState } from "react";
import { BarChart3 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ABERTAS } from "@/components/OcorrenciaUI";
import { BotaoPdfGrafico } from "@/components/BotaoPdfGrafico";
import type { Ocorrencia } from "@/lib/store";

type Periodo = 7 | 30 | 90;

const eixo = { fontSize: 11, fill: "var(--muted-foreground)" };
const dica = {
  contentStyle: {
    background: "var(--popover)",
    border: "1px solid var(--border)",
    borderRadius: 10,
    color: "var(--popover-foreground)",
    fontSize: 12,
  },
  labelStyle: { color: "var(--foreground)", fontWeight: 700 },
};
const animacao = { isAnimationActive: true, animationDuration: 650 };

function diaLocal(data: Date) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function encurtar(texto: string, limite = 25) {
  return texto.length > limite ? `${texto.slice(0, limite - 1)}…` : texto;
}

export function GraficosOcorrencias({
  ocorrencias,
  tipo,
}: {
  ocorrencias: Ocorrencia[];
  tipo: Ocorrencia["tipo"];
}) {
  const [periodo, setPeriodo] = useState<Periodo>(30);
  const nome = tipo === "avaria" ? "avarias" : "devoluções";

  // Refs dos gráficos (o botão de PDF de cada card aponta para o seu).
  const refEvolucao = useRef<HTMLDivElement>(null);
  const refSituacao = useRef<HTMLDivElement>(null);
  const refCategorias = useRef<HTMLDivElement>(null);

  const dados = useMemo(() => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const inicio = new Date(hoje);
    inicio.setDate(inicio.getDate() - (periodo - 1));
    const registros = ocorrencias.filter((o) => {
      const data = new Date(o.data);
      return !Number.isNaN(data.getTime()) && data >= inicio;
    });

    // Uma posição para cada dia, inclusive os dias sem ocorrência (zero real).
    const porDia = new Map<string, number>();
    for (let i = 0; i < periodo; i++) {
      const d = new Date(inicio);
      d.setDate(d.getDate() + i);
      porDia.set(diaLocal(d), 0);
    }
    registros.forEach((o) => {
      const chave = diaLocal(new Date(o.data));
      if (porDia.has(chave)) porDia.set(chave, (porDia.get(chave) ?? 0) + 1);
    });
    const evolucao = [...porDia].map(([chave, total]) => {
      const [ano, mes, dia] = chave.split("-").map(Number);
      const d = new Date(ano ?? 0, (mes ?? 1) - 1, dia ?? 1);
      return {
        dia: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
        total,
      };
    });

    const situacao = [
      {
        nome: "Em aberto",
        total: registros.filter((o) => ABERTAS.includes(o.status)).length,
        cor: "var(--neon-ambar)",
        classe: "neon-ambar",
      },
      {
        nome: "Concluídas",
        total: registros.filter((o) => o.status === "concluida").length,
        cor: "var(--neon-verde)",
        classe: "neon-verde",
      },
      {
        nome: "Canceladas",
        total: registros.filter((o) => o.status === "cancelada").length,
        cor: "var(--neon-vermelho)",
        classe: "neon-vermelho",
      },
    ];

    const contagem = new Map<string, number>();
    registros.forEach((o) => {
      const chave = o.classificacao.trim() || "Não informado";
      contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
    });
    const categorias = [...contagem]
      .map(([nomeCategoria, total]) => ({ nome: nomeCategoria, total }))
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"))
      .slice(0, 6);

    return { registros, evolucao, situacao, categorias };
  }, [ocorrencias, periodo]);

  return (
    <section className="mb-6" aria-label={`Gráficos de ${nome}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <BarChart3 className="h-5 w-5 text-primary" /> Análise gráfica
          </h2>
          <p className="text-xs text-muted-foreground">
            Registros por data da ocorrência, incluindo concluídos e cancelados.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Período</span>
          <select
            aria-label={`Período dos gráficos de ${nome}`}
            className="input py-1"
            value={periodo}
            onChange={(e) => setPeriodo(Number(e.target.value) as Periodo)}
          >
            <option value={7}>Últimos 7 dias</option>
            <option value={30}>Últimos 30 dias</option>
            <option value={90}>Últimos 90 dias</option>
          </select>
        </label>
      </div>

      {dados.registros.length === 0 ? (
        <div className="card p-6 text-center text-sm text-muted-foreground">
          ⚠️ Gráficos não calculados: não há {nome} registradas nos últimos {periodo} dias.
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <article className="card p-4 xl:col-span-2">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3 className="font-semibold">Evolução diária</h3>
                <p className="text-xs text-muted-foreground">
                  Quantidade de {nome} registradas em cada dia
                </p>
              </div>
              <span className="flex items-center gap-2">
                <BotaoPdfGrafico
                  titulo="Evolução diária"
                  arquivo={`evolucao-diaria-${nome}`}
                  alvo={refEvolucao}
                />
                <span className="rounded-full bg-secondary px-3 py-1 font-mono text-xs font-semibold">
                  {dados.registros.length} no período
                </span>
              </span>
            </div>
            <div
              className="grafico-neon"
              ref={refEvolucao}
              role="img"
              aria-label={`Evolução diária de ${nome}: ${dados.registros.length} registros no período`}
            >
              <ResponsiveContainer width="100%" height={230}>
                <LineChart data={dados.evolucao} margin={{ left: -22, right: 14, top: 12 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
                  <XAxis
                    dataKey="dia"
                    tick={eixo}
                    axisLine={false}
                    tickLine={false}
                    interval={periodo === 7 ? 0 : Math.floor(periodo / 8)}
                  />
                  <YAxis tick={eixo} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    {...dica}
                    labelFormatter={(label) => `Dia ${label}`}
                    formatter={(valor) => [`${Number(valor)} registro(s)`, "Quantidade"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="total"
                    name="Registros"
                    stroke="var(--neon-azul)"
                    className="neon-azul"
                    strokeWidth={3}
                    dot={{ r: 2.5, fill: "var(--neon-azul)" }}
                    activeDot={{ r: 5 }}
                    {...animacao}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </article>

          <article className="card p-4">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">Situação dos registros</h3>
                <p className="text-xs text-muted-foreground">
                  O que está em aberto, concluído ou cancelado
                </p>
              </div>
              <BotaoPdfGrafico
                titulo="Situação dos registros"
                arquivo={`situacao-dos-registros-${nome}`}
                alvo={refSituacao}
              />
            </div>
            <div
              className="grafico-neon"
              ref={refSituacao}
              role="img"
              aria-label={dados.situacao.map((s) => `${s.nome}: ${s.total}`).join("; ")}
            >
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={dados.situacao} margin={{ left: -22, right: 8, top: 22 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
                  <XAxis
                    dataKey="nome"
                    tick={eixo}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                  />
                  <YAxis tick={eixo} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip {...dica} formatter={(valor) => [`${Number(valor)} registro(s)`, "Quantidade"]} />
                  <Bar dataKey="total" name="Registros" radius={[6, 6, 0, 0]} {...animacao}>
                    {dados.situacao.map((s) => (
                      <Cell key={s.nome} fill={s.cor} className={s.classe} />
                    ))}
                    <LabelList
                      dataKey="total"
                      position="top"
                      style={{ fontSize: 12, fill: "var(--foreground)", fontWeight: 700 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>

          <article className="card p-4">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">
                  {tipo === "avaria" ? "Principais tipos de avaria" : "Principais motivos"}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Até 6 categorias com mais registros no período
                </p>
              </div>
              <BotaoPdfGrafico
                titulo={
                  tipo === "avaria" ? "Principais tipos de avaria" : "Principais motivos"
                }
                arquivo={
                  tipo === "avaria" ? "principais-tipos-de-avaria" : "principais-motivos"
                }
                alvo={refCategorias}
              />
            </div>
            <div
              className="grafico-neon"
              ref={refCategorias}
              role="img"
              aria-label={dados.categorias.map((c) => `${c.nome}: ${c.total}`).join("; ")}
            >
              <ResponsiveContainer
                width="100%"
                height={Math.max(250, dados.categorias.length * 38 + 30)}
              >
                <BarChart data={dados.categorias} layout="vertical" margin={{ left: 8, right: 36 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={eixo}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="nome"
                    width={145}
                    tick={eixo}
                    tickFormatter={(valor) => encurtar(String(valor))}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    {...dica}
                    formatter={(valor) => [`${Number(valor)} registro(s)`, "Quantidade"]}
                  />
                  <Bar
                    dataKey="total"
                    name="Registros"
                    fill="var(--neon-vermelho)"
                    className="neon-vermelho"
                    radius={[0, 6, 6, 0]}
                    {...animacao}
                  >
                    <LabelList
                      dataKey="total"
                      position="right"
                      style={{ fontSize: 12, fill: "var(--foreground)", fontWeight: 700 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>
        </div>
      )}
    </section>
  );
}

/**
 * Visão geral: avarias e devoluções juntas no mesmo gráfico (uma linha para
 * cada), com o total de cada tipo no período. Só usa os registros reais.
 */
export function GraficoAvariasDevolucoes({ ocorrencias }: { ocorrencias: Ocorrencia[] }) {
  const [periodo, setPeriodo] = useState<Periodo>(30);

  // Refs dos gráficos (o botão de PDF de cada card aponta para o seu).
  const refEvolucao = useRef<HTMLDivElement>(null);
  const refTotal = useRef<HTMLDivElement>(null);

  const dados = useMemo(() => {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const inicio = new Date(hoje);
    inicio.setDate(inicio.getDate() - (periodo - 1));
    const registros = ocorrencias.filter((o) => {
      const d = new Date(o.data);
      return !Number.isNaN(d.getTime()) && d >= inicio;
    });
    const porDia = new Map<string, { avaria: number; devolucao: number }>();
    for (let i = 0; i < periodo; i++) {
      const d = new Date(inicio);
      d.setDate(d.getDate() + i);
      porDia.set(diaLocal(d), { avaria: 0, devolucao: 0 });
    }
    registros.forEach((o) => {
      const item = porDia.get(diaLocal(new Date(o.data)));
      if (!item) return;
      if (o.tipo === "avaria") item.avaria++;
      else item.devolucao++;
    });
    const evolucao = [...porDia].map(([chave, v]) => {
      const [ano, mes, dia] = chave.split("-").map(Number);
      const d = new Date(ano ?? 0, (mes ?? 1) - 1, dia ?? 1);
      return { dia: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }), ...v };
    });
    const avarias = registros.filter((o) => o.tipo === "avaria");
    const devs = registros.filter((o) => o.tipo !== "avaria");
    const resumo = [
      { nome: "Avarias", total: avarias.length, abertas: avarias.filter((o) => ABERTAS.includes(o.status)).length, cor: "var(--neon-vermelho)", classe: "neon-vermelho" },
      { nome: "Devoluções", total: devs.length, abertas: devs.filter((o) => ABERTAS.includes(o.status)).length, cor: "var(--neon-ambar)", classe: "neon-ambar" },
    ];
    return { registros, evolucao, resumo };
  }, [ocorrencias, periodo]);

  return (
    <section className="mt-6" aria-label="Gráfico de avarias e devoluções">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <BarChart3 className="h-5 w-5 text-primary" /> Avarias e devoluções
          </h2>
          <p className="text-xs text-muted-foreground">Registros por data da ocorrência, os dois tipos juntos.</p>
        </div>
        <select
          aria-label="Período do gráfico de avarias e devoluções"
          className="input py-1"
          value={periodo}
          onChange={(e) => setPeriodo(Number(e.target.value) as Periodo)}
        >
          <option value={7}>Últimos 7 dias</option>
          <option value={30}>Últimos 30 dias</option>
          <option value={90}>Últimos 90 dias</option>
        </select>
      </div>
      {dados.registros.length === 0 ? (
        <div className="card p-6 text-center text-sm text-muted-foreground">
          ⚠️ Gráfico não calculado: não há avarias nem devoluções registradas nos últimos {periodo} dias.
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-3">
          <article className="card p-4 xl:col-span-2">
            <div className="mb-2 flex items-start justify-between gap-2">
              <h3 className="font-semibold">Evolução diária</h3>
              <BotaoPdfGrafico
                titulo="Evolução diária de avarias e devoluções"
                arquivo="evolucao-diaria-avarias-e-devolucoes"
                alvo={refEvolucao}
                legenda={[
                  { cor: "var(--neon-vermelho)", texto: "Avarias" },
                  { cor: "var(--neon-ambar)", texto: "Devoluções" },
                ]}
              />
            </div>
            <div className="grafico-neon" ref={refEvolucao} role="img" aria-label={dados.resumo.map((r) => `${r.nome}: ${r.total}`).join("; ")}>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={dados.evolucao} margin={{ left: -22, right: 14, top: 12 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
                  <XAxis dataKey="dia" tick={eixo} axisLine={false} tickLine={false} interval={periodo === 7 ? 0 : Math.floor(periodo / 8)} />
                  <YAxis tick={eixo} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip {...dica} labelFormatter={(l) => `Dia ${l}`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="avaria" name="Avarias" stroke="var(--neon-vermelho)" className="neon-vermelho" strokeWidth={3} dot={{ r: 2.5 }} {...animacao} />
                  <Line type="monotone" dataKey="devolucao" name="Devoluções" stroke="var(--neon-ambar)" className="neon-ambar" strokeWidth={3} dot={{ r: 2.5 }} {...animacao} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </article>
          <article className="card p-4">
            <div className="mb-2 flex items-start justify-between gap-2">
              <h3 className="font-semibold">Total no período</h3>
              <BotaoPdfGrafico
                titulo="Total no período"
                arquivo="total-no-periodo-avarias-e-devolucoes"
                alvo={refTotal}
              />
            </div>
            <div className="grafico-neon" ref={refTotal} role="img" aria-label={dados.resumo.map((r) => `${r.nome}: ${r.total}, ${r.abertas} em aberto`).join("; ")}>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={dados.resumo} margin={{ left: -22, right: 8, top: 22 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
                  <XAxis dataKey="nome" tick={eixo} axisLine={false} tickLine={false} />
                  <YAxis tick={eixo} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip {...dica} formatter={(v) => [`${Number(v)} registro(s)`, "Quantidade"]} />
                  <Bar dataKey="total" radius={[6, 6, 0, 0]} {...animacao}>
                    {dados.resumo.map((r) => <Cell key={r.nome} fill={r.cor} className={r.classe} />)}
                    <LabelList dataKey="total" position="top" style={{ fontSize: 12, fill: "var(--foreground)", fontWeight: 700 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Em aberto: {dados.resumo[0]?.abertas} avaria(s) · {dados.resumo[1]?.abertas} devolução(ões)
            </p>
          </article>
        </div>
      )}
    </section>
  );
}
