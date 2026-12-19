/**
 * ============================================================================
 * Tela: Respostas Tarefas — Controle Diário de Estoque
 * ----------------------------------------------------------------------------
 * Passo a passo:
 *   1. Arraste ou selecione os arquivos (um de cada vez ou todos juntos):
 *      PDF/TXT do Cronos (Inventário, Curva ABC, Movimentação), Excel/CSV
 *      (contagem física ou tabela de mínimos) e XML (NF-e, MDF-e).
 *   2. Na pergunta 2, digite a CONTAGEM FÍSICA: a divergência aparece na hora
 *      (+ sobra / − falta), em unidades e em %.
 *   3. Cada pergunta tem o botão "PDF desta pergunta".
 *   4. No fim, "GERAR RELATÓRIO FINAL" baixa o PDF completo (15 seções).
 *
 * Não entram nesta análise (conforme orientação): Recebimento de Produção,
 * Inserir conhecimento de transporte (CT-e) no Cronos e Envio ao financeiro
 * das planilhas de avarias/devoluções.
 * ============================================================================
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import {
  adicionarDocumentos,
  definirConfig,
  definirContagem,
  limparContagens,
  limparDocumentos,
  registrarHistorico,
  removerDocumento,
  restaurarReferencia,
  useAnaliseDados,
} from "@/lib/analise/dados";
import { lerArquivo, tipoDocLabel, type Documento } from "@/lib/analise/leitura";
import { analisar, tomEmoji, type Produto, type Secao, type Tom } from "@/lib/analise/motor";
import { gerarFolhaContagem, gerarPdf, gerarPdfsSeparados } from "@/lib/analise/pdf";
import { gerarExcel } from "@/lib/analise/excel";
import { anteriorA, comparar, resumir } from "@/lib/analise/historico";
import { fmt, setState, uid } from "@/lib/store";
import { NumeroAnimado, useFlash } from "@/components/Movimento";
import { Mascote } from "@/components/Mascote";
import { BotaoPdfGrafico } from "@/components/BotaoPdfGrafico";

export const Route = createFileRoute("/tarefas")({
  head: () => ({
    meta: [
      { title: "Respostas Tarefas — Primavera Estoque" },
      {
        name: "description",
        content:
          "Controle diário de estoque: cruzamento de Inventário, Curva ABC e Movimentação do Cronos, com PDF por tarefa e relatório final.",
      },
    ],
  }),
  component: Tarefas,
});

const corTom: Record<Tom, string> = {
  critico: "bg-critical-soft",
  atencao: "bg-warning-soft",
  monitorar: "bg-monitor-soft",
  normal: "",
  indefinido: "bg-muted/60",
};

function Tarefas() {
  const d = useAnaliseDados();
  const a = useMemo(
    () =>
      d.documentos.length
        ? analisar(d.documentos, d.contagens, d.referencia, d.config, d.dataContagem)
        : null,
    [d.documentos, d.contagens, d.referencia, d.config, d.dataContagem],
  );
  const [copiado, setCopiado] = useState(false);
  const [pdfMsg, setPdfMsg] = useState("");

  // Comparação com a análise anterior guardada (seção extra nº 16)
  const comp = useMemo(
    () => (a ? comparar(resumir(a), anteriorA(d.historico, a.cab.data)) : null),
    [a, d.historico],
  );

  // Guarda a análise do dia no histórico (1 s depois da última mudança)
  useEffect(() => {
    if (!a) return;
    const t = setTimeout(() => registrarHistorico(a), 1000);
    return () => clearTimeout(t);
  }, [a]);

  const avisar = (nome: string) => {
    setPdfMsg(`✅ ${nome} baixado`);
    setTimeout(() => setPdfMsg(""), 4000);
  };
  const pdf = (numeros: number[] = []) => {
    if (!a) return;
    avisar(gerarPdf(a, numeros, comp ? [comp] : []));
  };
  const excel = () => a && avisar(gerarExcel(a));
  // Um PDF por tarefa, todos dentro de um .zip
  const separados = () => a && avisar(gerarPdfsSeparados(a, comp ? [comp] : []));
  const copiar = async () => {
    if (!a) return;
    await navigator.clipboard.writeText(a.whatsapp);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  return (
    <AppShell
      title="📝 Respostas Tarefas — Controle Diário"
      actions={
        a && (
          <>
            <button className="btn-secondary" onClick={copiar}>
              {copiado ? "✅ Copiado" : "📋 WhatsApp"}
            </button>
            <button className="btn-secondary" onClick={excel}>
              📊 Excel
            </button>
            <button className="btn-secondary" onClick={separados}>
              🗂️ PDFs 1 a 1
            </button>
            <button className="btn-primary" onClick={() => pdf()}>
              📑 Relatório final (PDF)
            </button>
          </>
        )
      }
    >
      {pdfMsg && (
        <div className="mv-toast fixed bottom-6 right-6 z-50 rounded-lg bg-ok px-4 py-3 text-sm font-medium text-white shadow-lg">
          {pdfMsg}
        </div>
      )}

      <Envio />

      {!a ? (
        <div className="card mt-6 flex justify-center p-6">
          <Mascote
            humor="ola"
            compacto
            fala={
              <>
                Me envie pelo menos um relatório do Cronos. O ideal são os três:{" "}
                <b>Inventário do Estoque</b>, <b>Curva ABC de Vendas</b> e{" "}
                <b>Movimentação por Produto</b>. Pode arrastar todos juntos!
              </>
            }
          />
        </div>
      ) : (
        <>
          {/* Cabeçalho do relatório */}
          <section className="card mt-6 p-5">
            <div className="eyebrow">Produtos Primavera — RN / Vendas</div>
            <h2 className="mt-1 text-xl font-bold text-vinho">
              RESPOSTAS TAREFAS — CONTROLE DIÁRIO DE ESTOQUE
            </h2>
            <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm md:grid-cols-2">
              <div>
                <dt className="inline text-muted-foreground">Data de referência: </dt>
                <dd className="inline font-semibold">{a.cab.data}</dd>
              </div>
              <div>
                <dt className="inline text-muted-foreground">Filial: </dt>
                <dd className="inline font-semibold">{a.cab.filial}</dd>
              </div>
              <div className="md:col-span-2">
                <dt className="inline text-muted-foreground">Período analisado: </dt>
                <dd className="inline">{a.cab.periodo}</dd>
              </div>
              <div className="md:col-span-2">
                <dt className="text-muted-foreground">Relatórios utilizados:</dt>
                <dd>
                  <ul className="ml-4 list-disc text-xs">
                    {a.cab.relatorios.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            </dl>
          </section>

          <ResumoMascote produtos={a.produtos} />
          <Placar produtos={a.produtos} />
          <Grupos grupos={a.grupos} />

          {/* Atalhos para as perguntas */}
          <nav className="sticky top-0 z-10 -mx-2 mt-4 flex flex-wrap gap-1.5 bg-background/95 px-2 py-2 backdrop-blur">
            {a.secoes.map((s) => (
              <a
                key={s.n}
                href={`#sec-${s.n}`}
                className="mv-troca rounded-full border bg-card px-3 py-1 text-xs font-medium hover:border-primary hover:text-primary"
              >
                {s.n}. {s.titulo.replace(/ e cruzamento.*$/, "")}
              </a>
            ))}
          </nav>

          <div className="mv-cascata mt-4 space-y-6">
            {a.secoes.map((s) => (
              <SecaoCard key={s.n} s={s} onPdf={() => pdf([s.n])}>
                {s.n === 2 && (
                  <Contagem
                    produtos={a.produtos}
                    onFolha={(todos, saldo) =>
                      avisar(
                        gerarFolhaContagem(
                          a,
                          todos
                            ? a.produtos
                            : a.produtos.filter(
                                (p) =>
                                  p.matriz === "critico" ||
                                  p.matriz === "atencao" ||
                                  p.fisico != null,
                              ),
                          saldo,
                        ),
                      )
                    }
                  />
                )}
              </SecaoCard>
            ))}
            {comp && (
              <SecaoCard s={comp} onPdf={() => pdf([16])}>
                <Evolucao />
              </SecaoCard>
            )}
          </div>

          {/* Final */}
          <section className="card mt-8 border-2 border-primary/40 p-6">
            <h2 className="text-lg font-bold text-vinho">Finalizar</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              O relatório final traz as 15 seções na ordem do prompt, com fórmulas, períodos,
              limitações e gráficos, a comparação com a análise anterior e o resumo para WhatsApp em
              anexo. Produtos em KG ficam fora. O Excel traz uma aba por pergunta.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button className="btn-primary px-6 py-3 text-base" onClick={() => pdf()}>
                📑 GERAR RELATÓRIO FINAL (PDF)
              </button>
              <button className="btn-primary px-5 py-3 text-base" onClick={separados}>
                🗂️ BAIXAR PDF DE CADA TAREFA (1 a 1)
              </button>
              <button className="btn-secondary px-5" onClick={excel}>
                📊 Baixar Excel (aba por pergunta)
              </button>
              <button className="btn-secondary" onClick={copiar}>
                {copiado ? "✅ Copiado" : "📋 Copiar resumo para WhatsApp"}
              </button>
              <AtualizarPainel produtos={a.produtos} />
            </div>
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium">
                Ver o resumo para WhatsApp
              </summary>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-muted p-3 text-xs">
                {a.whatsapp}
              </pre>
            </details>
          </section>
        </>
      )}
    </AppShell>
  );
}

/* ---------------- Placar (resumo animado da matriz) ---------------- */

function Placar({ produtos }: { produtos: Produto[] }) {
  const itens: { rotulo: string; n: number; classe: string; href: string; pulso?: boolean }[] = [
    {
      rotulo: "Ação imediata",
      n: produtos.filter((p) => p.matriz === "critico").length,
      classe: "bg-critical-soft text-critical",
      href: "#sec-9",
      pulso: true,
    },
    {
      rotulo: "Acompanhar",
      n: produtos.filter((p) => p.matriz === "atencao").length,
      classe: "bg-warning-soft text-warning",
      href: "#sec-12",
    },
    {
      rotulo: "Monitorar",
      n: produtos.filter((p) => p.matriz === "monitorar").length,
      classe: "bg-monitor-soft text-monitor",
      href: "#sec-12",
    },
    {
      rotulo: "Normal",
      n: produtos.filter((p) => p.matriz === "normal").length,
      classe: "bg-ok-soft text-ok",
      href: "#sec-12",
    },
    {
      rotulo: "Contados",
      n: produtos.filter((p) => p.fisico != null).length,
      classe: "bg-card",
      href: "#sec-2",
    },
  ];
  return (
    <div className="mv-cascata mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
      {itens.map((i) => (
        <a key={i.rotulo} href={i.href} className={`mv-elevar rounded-xl border p-4 ${i.classe}`}>
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide">
            {i.pulso && i.n > 0 && <span className="mv-pulso inline-block h-2 w-2 bg-critical" />}
            {i.rotulo}
          </div>
          <div className="mt-1 font-mono text-3xl font-bold">
            <NumeroAnimado valor={i.n} />
          </div>
        </a>
      ))}
    </div>
  );
}

/* ---------------- Mascote: resumo do dia ---------------- */

/** O Mascote Primavera resume a situação em uma frase (só fatos dos relatórios). */
function ResumoMascote({ produtos }: { produtos: Produto[] }) {
  const crit = produtos.filter((p) => p.matriz === "critico");
  const neg = produtos.filter((p) => p.negativo).length;
  const zd = produtos.filter((p) => p.zerado && p.demanda).length;
  const humor = crit.length ? "alerta" : "comemorar";
  const fala = crit.length ? (
    <>
      Hoje temos <b>{crit.length} produto(s) em ação imediata</b>
      {neg ? `, ${neg} negativo(s)` : ", nenhum negativo"}
      {zd ? ` e ${zd} zerado(s) com venda no período` : ""}. Comece pela pergunta 9 (Produtos
      críticos) e pela folha de contagem.
    </>
  ) : (
    <>
      Nenhum produto em ação imediata nos dados de hoje. Vale conferir os itens em acompanhamento.
    </>
  );
  return <Mascote variante="avatar" humor={humor} fala={fala} fechavel className="mt-4" />;
}

/* ---------------- Grupos analisados ---------------- */

/** Escolhe quais grupos do Inventário entram na análise (materiais ficam fora por padrão). */
function Grupos({ grupos }: { grupos: { nome: string; qtd: number; excluido: boolean }[] }) {
  const { config } = useAnaliseDados();
  if (!grupos.length) return null;
  const fora = grupos.filter((g) => g.excluido);
  const alternar = (nome: string) => {
    const atuais = grupos.filter((g) => g.excluido).map((g) => g.nome);
    const novos = atuais.includes(nome) ? atuais.filter((n) => n !== nome) : [...atuais, nome];
    definirConfig({ ...config, gruposExcluidos: novos });
  };
  return (
    <details className="card mt-4 p-4 text-sm">
      <summary className="cursor-pointer font-medium">
        Grupos analisados: {grupos.length - fora.length} de {grupos.length}
        {fora.length > 0 && (
          <span className="text-muted-foreground">
            {" "}
            · fora: {fora.map((g) => g.nome.replace(/^\d+\.\d+\s*-\s*/, "")).join(", ")}
          </span>
        )}
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">
        Desmarque os grupos que não são produto de venda (embalagens, matéria-prima, imobilizados).
        A escolha fica salva.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {grupos.map((g) => (
          <label
            key={g.nome}
            className={`mv-troca flex items-center gap-2 rounded-lg border px-3 py-2 ${g.excluido ? "bg-muted text-muted-foreground line-through" : "bg-card"}`}
          >
            <input type="checkbox" checked={!g.excluido} onChange={() => alternar(g.nome)} />
            <span className="flex-1">{g.nome}</span>
            <span className="font-mono text-xs">{g.qtd}</span>
          </label>
        ))}
      </div>
      {config.gruposExcluidos && (
        <button
          className="mt-2 text-xs font-medium text-primary"
          onClick={() => definirConfig({ ...config, gruposExcluidos: null })}
        >
          Voltar ao padrão (grupos 98 e 99 fora)
        </button>
      )}
    </details>
  );
}

/* ---------------- Evolução (gráfico do histórico) ---------------- */

function Evolucao() {
  const { historico } = useAnaliseDados();
  const refGrafico = useRef<HTMLDivElement>(null);
  if (historico.length < 2)
    return (
      <p className="rounded-lg bg-secondary p-3 text-sm">
        📈 O gráfico de evolução aparece a partir da 2ª análise guardada ({historico.length} até
        agora). Cada data de referência fica guardada automaticamente.
      </p>
    );
  const dados = historico.map((h) => ({
    data: h.data.slice(0, 5),
    "Ação imediata": h.totais.acao,
    "Abaixo do mínimo": h.totais.abaixoMin,
    Zerados: h.totais.zerados,
    Negativos: h.totais.negativos,
  }));
  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">
          📈 Evolução ({historico.length} análises guardadas)
        </span>
        <BotaoPdfGrafico
          titulo="Evolução das análises"
          arquivo="evolucao-tarefas"
          alvo={refGrafico}
          legenda={[
            { cor: "#c62a1f", texto: "Ação imediata" },
            { cor: "#d6781a", texto: "Abaixo do mínimo" },
            { cor: "#c4a018", texto: "Zerados" },
            { cor: "#5c1a22", texto: "Negativos" },
          ]}
        />
      </div>
      <div className="h-64" ref={refGrafico}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e8ddd0" />
            <XAxis dataKey="data" fontSize={11} />
            <YAxis fontSize={11} allowDecimals={false} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="Ação imediata" stroke="#c62a1f" strokeWidth={2.5} dot />
            <Line type="monotone" dataKey="Abaixo do mínimo" stroke="#d6781a" strokeWidth={2} dot />
            <Line type="monotone" dataKey="Zerados" stroke="#c4a018" strokeWidth={2} dot />
            <Line type="monotone" dataKey="Negativos" stroke="#5c1a22" strokeWidth={2} dot />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ---------------- Envio de arquivos ---------------- */

function Envio() {
  const d = useAnaliseDados();
  const input = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const [arrastando, setArrastando] = useState(false);
  const [progresso, setProgresso] = useState<{ atual: number; total: number; nome: string } | null>(
    null,
  );

  const receber = async (lista: FileList | File[] | null) => {
    const files = Array.from(lista ?? []);
    if (input.current) input.current.value = "";
    if (!files.length) return;
    setLendo(true);
    setErros([]);
    const ok: Documento[] = [];
    const errs: string[] = [];
    for (const [i, f] of files.entries()) {
      setProgresso({ atual: i + 1, total: files.length, nome: f.name });
      try {
        ok.push(await lerArquivo(f));
      } catch (e) {
        errs.push((e as Error).message);
      }
    }
    adicionarDocumentos(ok);
    setErros(errs);
    setLendo(false);
    setProgresso(null);
  };

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Documentos do dia</div>
          <p className="mt-1 text-sm text-muted-foreground">
            Selecione um arquivo de cada vez ou vários de uma vez. Relatórios de 30 dias, mais ou
            menos dias: todos são aceitos e cruzados, cada um com o próprio período.
          </p>
        </div>
        {d.documentos.length > 0 && (
          <button
            className="btn-secondary py-1 text-xs"
            onClick={() => confirm("Remover todos os documentos da análise?") && limparDocumentos()}
          >
            Limpar documentos
          </button>
        )}
      </div>

      <input
        ref={input}
        type="file"
        multiple
        accept=".pdf,.txt,.xlsx,.xls,.csv,.ods,.xml"
        className="hidden"
        onChange={(e) => receber(e.target.files)}
      />
      <button
        disabled={lendo}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          receber(e.dataTransfer.files);
        }}
        className={`mv-troca mt-4 w-full rounded-xl border-2 border-dashed p-6 text-center transition-transform ${lendo ? "mv-carregando border-ambar" : arrastando ? "scale-[1.01] border-primary bg-secondary" : "bg-background hover:border-primary"}`}
      >
        {lendo ? (
          <div className="flex justify-center">
            <img
              src="/mascote/mascote-avatar.png"
              alt=""
              className="mv-flutuar h-14 w-14 rounded-full border-2 border-ambar bg-secondary object-cover object-top"
            />
          </div>
        ) : (
          <div className="text-3xl">📥</div>
        )}
        <div className="mt-1 font-semibold">
          {lendo
            ? `Lendo ${progresso?.atual ?? 1} de ${progresso?.total ?? 1}…`
            : arrastando
              ? "Solte os arquivos aqui"
              : "Clique ou arraste os arquivos aqui"}
        </div>
        {lendo && progresso && (
          <div className="truncate text-xs text-muted-foreground">{progresso.nome}</div>
        )}
        <div className="text-xs text-muted-foreground">
          PDF ou TXT do Cronos · Excel / CSV (contagem física ou estoque mínimo) · XML de NF-e e
          MDF-e
        </div>
      </button>

      {erros.length > 0 && (
        <ul className="mv-tremer mt-3 space-y-1 rounded-lg bg-critical-soft p-3 text-sm text-critical">
          {erros.map((e, i) => (
            <li key={i}>⚠️ {e}</li>
          ))}
        </ul>
      )}

      {d.documentos.length > 0 && (
        <ul className="mv-cascata mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {d.documentos.map((doc) => (
            <li
              key={doc.id}
              className="mv-elevar relative rounded-lg border bg-background p-3 text-xs"
            >
              <button
                className="absolute right-2 top-2 text-muted-foreground hover:text-critical"
                title="Remover"
                onClick={() => removerDocumento(doc.id)}
              >
                ✕
              </button>
              <div className="pr-5 text-sm font-semibold">{tipoDocLabel[doc.tipo]}</div>
              <div className="truncate text-muted-foreground">{doc.arquivo}</div>
              <div className="mt-1 space-y-0.5">
                {doc.emissao && (
                  <div>
                    Emissão: <b>{doc.emissao}</b>
                  </div>
                )}
                {doc.filial && (
                  <div>
                    Filial:{" "}
                    {doc.filiais && doc.filiais.length > 1 ? doc.filiais.join(" / ") : doc.filial}
                  </div>
                )}
                {"periodo" in doc && (
                  <div>
                    Período: <b>{doc.periodo?.texto ?? "não identificado"}</b>
                  </div>
                )}
                {"posicao" in doc && doc.posicao && (
                  <div>
                    Posição até: <b>{doc.posicao}</b>
                  </div>
                )}
                {doc.tipo === "nfe" && (
                  <div>
                    NF {doc.numero} · {doc.operacao} · {doc.itens.length} item(ns)
                  </div>
                )}
                {doc.tipo === "mdfe" && (
                  <div>
                    MDF-e {doc.numero} · {doc.nfes.length} NF-e
                  </div>
                )}
                {"itens" in doc && doc.tipo !== "nfe" && (
                  <div>{fmt(doc.itens.length)} linha(s) lidas</div>
                )}
                {doc.avisos.map((av, i) => (
                  <div key={i} className="text-warning">
                    ⚠️ {av}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium">
          Tabela de Referência e critérios de análise
        </summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border p-3">
            <div>
              <b>{d.referencia.length}</b> produtos com estoque mínimo e classe ABC · fonte:{" "}
              {d.referenciaFonte}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Para atualizar o mínimo ou incluir produtos novos, use a tela{" "}
              <Link to="/cadastro" className="font-medium text-primary underline">
                📚 Estoque mínimo e produtos
              </Link>
              .
            </p>
            {!d.referenciaFonte.startsWith("padrão") && (
              <button className="btn-secondary mt-2 py-1 text-xs" onClick={restaurarReferencia}>
                Voltar à tabela padrão
              </button>
            )}
          </div>
          <Criterios />
        </div>
      </details>
    </section>
  );
}

function Criterios() {
  const { config: c } = useAnaliseDados();
  const campo = (rotulo: string, valor: number, set: (n: number) => void) => (
    <label className="text-xs">
      <span className="text-muted-foreground">{rotulo}</span>
      <input
        type="number"
        min={1}
        className="input mt-1 w-full py-1 font-mono"
        value={valor}
        onChange={(e) => set(Math.max(1, Number(e.target.value) || 1))}
      />
    </label>
  );
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">
        Critérios SUGERIDOS de análise (não são parâmetros oficiais do Cronos). Aparecem escritos no
        relatório.
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {campo("Cobertura 🔴 até (dias)", c.cobertura.critico, (n) =>
          definirConfig({ ...c, cobertura: { ...c.cobertura, critico: n } }),
        )}
        {campo("Cobertura 🟠 até", c.cobertura.atencao, (n) =>
          definirConfig({ ...c, cobertura: { ...c.cobertura, atencao: n } }),
        )}
        {campo("Cobertura 🟡 até", c.cobertura.monitorar, (n) =>
          definirConfig({ ...c, cobertura: { ...c.cobertura, monitorar: n } }),
        )}
        {campo("Horizonte p/ qtd. necessária (dias)", c.horizonte, (n) =>
          definirConfig({ ...c, horizonte: n }),
        )}
        {campo("Alta movimentação: quantos", c.topAlta, (n) => definirConfig({ ...c, topAlta: n }))}
      </div>
    </div>
  );
}

/* ---------------- Seção genérica ---------------- */

function SecaoCard({
  s,
  onPdf,
  children,
}: {
  s: Secao;
  onPdf: () => void;
  children?: React.ReactNode;
}) {
  return (
    <section id={`sec-${s.n}`} className="card scroll-mt-16">
      <div className="card-head">
        <h2 className="text-lg font-bold text-vinho">
          {s.n}. {s.titulo}
        </h2>
        <button className="btn-secondary py-1 text-xs" onClick={onPdf}>
          📄 PDF desta pergunta
        </button>
      </div>
      <div className="space-y-4 p-4">
        {s.textos.length > 0 && (
          <div className="space-y-1 text-sm">
            {s.textos.map((t, i) => (
              <p key={i}>{t}</p>
            ))}
          </div>
        )}
        {children}
        {s.tabelas.map((t, i) => (
          <TabelaView key={i} t={t} />
        ))}
        {s.notas.map((n, i) => (
          <p key={i} className="text-xs text-muted-foreground">
            Obs.: {n}
          </p>
        ))}
      </div>
    </section>
  );
}

function TabelaView({ t }: { t: Secao["tabelas"][number] }) {
  const [todos, setTodos] = useState(false);
  const LIM = 60;
  const linhas = todos ? t.linhas : t.linhas.slice(0, LIM);
  return (
    <div>
      {t.titulo && <h3 className="mb-2 text-sm font-bold">{t.titulo}</h3>}
      {t.linhas.length === 0 ? (
        <p className="rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">
          {t.vazio ?? "Nenhum produto identificado nos dados disponíveis."}
        </p>
      ) : (
        <div className="max-h-[520px] overflow-auto rounded-lg border">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-vinho text-white">
              <tr>
                {t.colunas.map((c) => (
                  <th key={c} className="px-2 py-1.5 text-left font-semibold">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, i) => (
                <tr key={i} className={`border-t align-top ${l.tom ? corTom[l.tom] : ""}`}>
                  {l.celulas.map((c, j) => (
                    <td
                      key={j}
                      className={`px-2 py-1.5 ${j === 0 ? "whitespace-nowrap font-mono" : ""}`}
                    >
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {t.linhas.length > LIM && (
        <button className="mt-1 text-xs font-medium text-primary" onClick={() => setTodos(!todos)}>
          {todos
            ? "Mostrar menos"
            : `Mostrar todas as ${t.linhas.length} linhas (o PDF sempre traz todas)`}
        </button>
      )}
    </div>
  );
}

/* ---------------- Contagem física (pergunta 2) ---------------- */

function Contagem({
  produtos,
  onFolha,
}: {
  produtos: Produto[];
  onFolha: (todos: boolean, mostrarSaldo: boolean) => void;
}) {
  const d = useAnaliseDados();
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<"precisam" | "todos" | "contados">("precisam");
  // Leitor de código de barras (funciona como teclado: digita o código + Enter)
  const [bipe, setBipe] = useState("");
  const [somar, setSomar] = useState(false);
  const [destaque, setDestaque] = useState<string | null>(null);
  const [msgBipe, setMsgBipe] = useState<{ ok: boolean; texto: string } | null>(null);
  const [folhaTodos, setFolhaTodos] = useState(false);
  const [folhaSaldo, setFolhaSaldo] = useState(false);

  const bipar = () => {
    const cod = bipe.trim();
    setBipe("");
    if (!cod) return;
    const p = produtos.find((x) => x.codigo === cod || x.codigo === cod.replace(/^0+/, ""));
    if (!p) {
      setMsgBipe({
        ok: false,
        texto: `Código "${cod}" não está na análise (ou é KG / grupo fora).`,
      });
      return;
    }
    if (somar) {
      // Modo bipagem: cada leitura soma 1 unidade
      const total = (p.fisico ?? 0) + 1;
      definirContagem(p.codigo, total);
      setMsgBipe({ ok: true, texto: `+1 ${p.nome} → contado ${total.toLocaleString("pt-BR")}` });
    } else {
      // Vai até a linha do produto e coloca o cursor no campo de contagem
      setMsgBipe({ ok: true, texto: `${p.codigo} — ${p.nome}: digite a quantidade` });
      setQ("");
      if (
        filtro !== "todos" &&
        !(
          p.fisico != null ||
          (filtro === "precisam" && (p.matriz === "critico" || p.matriz === "atencao"))
        )
      )
        setFiltro("todos");
      setTimeout(() => {
        const el = document.getElementById(`cont-${p.codigo}`) as HTMLInputElement | null;
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        el?.focus();
        el?.select();
      }, 80);
    }
    setDestaque(p.codigo);
    setTimeout(() => setDestaque(null), 900);
  };
  const lista = produtos
    .filter((p) =>
      filtro === "todos"
        ? true
        : filtro === "contados"
          ? p.fisico != null
          : p.fisico != null || p.matriz === "critico" || p.matriz === "atencao",
    )
    .filter((p) => !q || p.codigo.includes(q) || p.nome.toLowerCase().includes(q.toLowerCase()));
  const contados = produtos.filter((p) => p.fisico != null);
  const soma = (f: (p: Produto) => boolean) => contados.filter(f).length;
  const tudoConfere = contados.length >= 5 && contados.every((p) => p.divergencia === 0);

  return (
    <div className="rounded-xl border-2 border-primary/30 bg-secondary/40 p-4">
      {tudoConfere && (
        <Mascote
          key={contados.length}
          variante="avatar"
          humor="comemorar"
          compacto
          className="mb-3"
          fala={`Show! Os ${contados.length} produtos contados conferem com o sistema. 👏`}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold">✍️ Contagem física manual</h3>
          <p className="text-xs text-muted-foreground">
            Digite o que contou no depósito. A divergência aparece na hora:{" "}
            <b className="text-warning">+ sobra</b> (físico maior) ·{" "}
            <b className="text-critical">− falta</b> (físico menor). Também aceita planilha Excel
            com colunas Código e Contagem.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="pill bg-card">
            {contados.length} contados{d.dataContagem ? ` em ${d.dataContagem}` : ""}
          </span>
          <span className="pill bg-ok-soft text-ok">
            ✅ {soma((p) => p.divergencia === 0)} conferem
          </span>
          <span className="pill bg-warning-soft text-warning">
            ⬆ {soma((p) => (p.divergencia ?? 0) > 0)} sobra
          </span>
          <span className="pill bg-critical-soft text-critical">
            ⬇ {soma((p) => (p.divergencia ?? 0) < 0)} falta
          </span>
        </div>
      </div>
      {/* Leitor de código de barras e folha para imprimir */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            📷 Bipar (leitor de código de barras)
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              className="input w-48 py-1 font-mono"
              placeholder="Bipe ou digite + Enter"
              value={bipe}
              onChange={(e) => setBipe(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && bipar()}
            />
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={somar} onChange={(e) => setSomar(e.target.checked)} />
              Cada bipe soma 1 unidade
            </label>
          </div>
          {msgBipe && (
            <p
              key={msgBipe.texto}
              className={`mt-2 text-xs font-medium ${msgBipe.ok ? "mv-toast text-ok" : "mv-tremer text-critical"}`}
            >
              {msgBipe.texto}
            </p>
          )}
        </div>
        <div className="rounded-lg border bg-card p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            🖨️ Folha de contagem (quartas e sextas)
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <select
              className="input py-1"
              value={folhaTodos ? "todos" : "precisam"}
              onChange={(e) => setFolhaTodos(e.target.value === "todos")}
            >
              <option value="precisam">Só os que precisam de conferência</option>
              <option value="todos">Todos os produtos</option>
            </select>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={folhaSaldo}
                onChange={(e) => setFolhaSaldo(e.target.checked)}
              />
              Mostrar saldo do sistema
            </label>
            <button
              className="btn-primary py-1 text-xs"
              onClick={() => onFolha(folhaTodos, folhaSaldo)}
            >
              Baixar PDF para imprimir
            </button>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Críticos primeiro, depois por grupo. Sem o saldo = contagem cega (recomendado).
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          className="input w-64 py-1"
          placeholder="🔎 Código ou produto"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className="input py-1"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value as typeof filtro)}
        >
          <option value="precisam">Precisam de conferência</option>
          <option value="contados">Só os já contados</option>
          <option value="todos">Todos os produtos</option>
        </select>
        <span className="text-xs text-muted-foreground">{lista.length} produto(s)</span>
        {contados.length > 0 && (
          <button
            className="ml-auto text-xs text-muted-foreground hover:text-critical"
            onClick={() => confirm("Apagar todas as contagens digitadas?") && limparContagens()}
          >
            Apagar contagens
          </button>
        )}
      </div>
      <div className="mt-3 max-h-[480px] overflow-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-[1] bg-muted text-xs">
            <tr>
              <th className="th">Código</th>
              <th className="th">Produto</th>
              <th className="th text-right">Saldo sistêmico</th>
              <th className="th text-right">Contagem física</th>
              <th className="th text-right">Divergência</th>
              <th className="th text-right">%</th>
              <th className="th">Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <LinhaContagem
                key={`${p.codigo}:${p.fisico ?? ""}`}
                p={p}
                destaque={destaque === p.codigo}
              />
            ))}
            {lista.length === 0 && (
              <tr>
                <td colSpan={7} className="td py-6 text-center text-muted-foreground">
                  Nenhum produto neste filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Linha com o campo de contagem: calcula a divergência enquanto digita. */
function LinhaContagem({ p, destaque = false }: { p: Produto; destaque?: boolean }) {
  const [txt, setTxt] = useState(p.fisico == null ? "" : String(p.fisico).replace(".", ","));
  const n = txt.trim() === "" ? null : Number(txt.trim().replace(/\./g, "").replace(",", "."));
  const valido = n != null && Number.isFinite(n) && n >= 0;
  const div = valido && p.saldo != null ? +(n! - p.saldo).toFixed(4) : null;
  const pct = div != null && p.saldo ? (div / Math.abs(p.saldo)) * 100 : null;
  const gravar = () => {
    if (txt.trim() === "") definirContagem(p.codigo, null);
    else if (valido) definirContagem(p.codigo, n!);
  };
  const cor = div == null ? "" : div === 0 ? "text-ok" : div > 0 ? "text-warning" : "text-critical";
  const flash = useFlash(div); // a diferença pisca quando muda
  return (
    <tr
      className={`border-t ${destaque ? "mv-flash" : ""} ${div != null && div !== 0 ? (div < 0 ? "bg-critical-soft/50" : "bg-warning-soft/50") : ""}`}
    >
      <td className="td font-mono text-xs">{p.codigo}</td>
      <td className="td">
        {p.nome} <span className="text-xs text-muted-foreground">{p.unidade}</span>{" "}
        {p.matriz !== "normal" && <span title={p.motivos.join("; ")}>{tomEmoji[p.matriz]}</span>}
      </td>
      <td className="td text-right font-mono">{fmt(p.saldo, 2)}</td>
      <td className="td text-right">
        <input
          id={`cont-${p.codigo}`}
          className={`input w-28 py-1 text-right font-mono ${txt && !valido ? "mv-tremer border-critical" : ""}`}
          inputMode="decimal"
          placeholder="contar"
          value={txt}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={gravar}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              gravar();
              const campos = [
                ...document.querySelectorAll<HTMLInputElement>("input[placeholder='contar']"),
              ];
              campos[campos.indexOf(e.currentTarget) + 1]?.focus();
            }
          }}
        />
      </td>
      <td className={`td text-right font-mono text-base font-bold ${cor} ${flash}`}>
        {div == null ? "—" : `${div > 0 ? "+" : ""}${fmt(div, 2)}`}
      </td>
      <td className={`td text-right font-mono text-xs ${cor}`}>
        {pct == null
          ? div != null && p.saldo === 0
            ? "saldo 0"
            : "—"
          : `${pct > 0 ? "+" : ""}${fmt(pct, 1)}%`}
      </td>
      <td className="td text-xs">
        {div == null
          ? txt && !valido
            ? "valor inválido"
            : "aguardando contagem"
          : div === 0
            ? "✅ Confere"
            : div > 0
              ? "⬆ Sobra física"
              : "⬇ Falta física"}
      </td>
    </tr>
  );
}

/* ---------------- Integração com o painel ---------------- */

/** Envia o resultado do cruzamento para o Dashboard (saldo, mínimo, consumo e curva). */
function AtualizarPainel({ produtos }: { produtos: Produto[] }) {
  const [feito, setFeito] = useState(false);
  const atualizar = () => {
    const agora = new Date().toISOString();
    setState((s) => {
      const novos = { ...s.produtos };
      let n = 0,
        at = 0;
      for (const p of produtos) {
        if (p.saldo == null) continue;
        if (novos[p.codigo]) at++;
        else n++;
        novos[p.codigo] = {
          codigo: p.codigo,
          nome: p.nome,
          unidade: p.unidade,
          categoria: p.grupo,
          saldo: p.saldo,
          minimo: p.minimo,
          consumo: p.consumoDia,
          curva: p.classe,
          divergencia: p.difRelatorios.join("; ") || null,
        };
      }
      return {
        ...s,
        produtos: novos,
        fonte: "pdf",
        ultimaAtualizacao: agora,
        importacoes: [
          {
            id: uid(),
            arquivo: "Respostas Tarefas (cruzamento)",
            data: agora,
            usuario: s.rules.usuario,
            tipo: "Cruzamento Inventário + ABC + Movimentação + Tabela de Referência",
            registros: produtos.length,
            novos: n,
            atualizados: at,
            ignorados: 0,
            erros: [],
          },
          ...s.importacoes,
        ],
      };
    });
    setFeito(true);
  };
  return (
    <button className="btn-secondary" onClick={atualizar}>
      {feito ? "✅ Painel atualizado" : "🔄 Atualizar o Dashboard com estes dados"}
    </button>
  );
}
