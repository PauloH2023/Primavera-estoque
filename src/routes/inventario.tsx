/**
 * ============================================================================
 * Tela: Inventário Cíclico / Geral
 * ----------------------------------------------------------------------------
 * Etapas:
 *   1ª CONTAGEM   → conta todos os itens (contagem "cega": o saldo do sistema
 *                   fica escondido para não influenciar quem conta)
 *   2ª CONTAGEM   → recontagem SÓ dos itens que deram diferença na 1ª
 *   CONCILIAÇÃO   → o app sugere o valor final; você confirma ou corrige
 *   FINALIZADO    → cada diferença vira ajuste pendente (tela Ajustes)
 *
 * Cíclico = um pedaço do estoque (ex.: curva A, um grupo, itens críticos).
 * Geral   = todos os produtos importados.
 * ============================================================================
 */
import { ArrowLeft, Check, Download, Plus } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { baixarPdfLista } from "@/lib/pdfPadrao";
import { AppShell, EmptyData } from "@/components/AppShell";
import {
  avancarInventario,
  avisoInativo,
  contarInventario,
  contarInventarioEmbalagens,
  lerCodigo,
  criarInventario,
  excluirInventario,
  precisaC2,
  sugestaoFinal,
} from "@/lib/operacao";
import { analyze, fmt, fmtDate, useAppState, type Inventario, type Product } from "@/lib/store";
import {
  embalagensDoProduto,
  fichaDe,
  normalizarUnid,
  separarMultiplicador,
  type EmbalagemProduto,
} from "@/lib/fichas";

export const Route = createFileRoute("/inventario")({
  head: () => ({
    meta: [
      { title: "Inventário — Primavera Estoque" },
      {
        name: "description",
        content: "Inventário cíclico e geral com 1ª e 2ª contagem e conciliação.",
      },
    ],
  }),
  component: InventarioPage,
});

const etapaLabel: Record<Inventario["etapa"], string> = {
  contagem1: "1ª contagem",
  contagem2: "2ª contagem",
  conciliacao: "Conciliação",
  finalizado: "Finalizado",
};
const ETAPAS: Inventario["etapa"][] = ["contagem1", "contagem2", "conciliacao", "finalizado"];

function InventarioPage() {
  const s = useAppState();
  const [sel, setSel] = useState<string | null>(null);
  const inv = s.inventarios.find((i) => i.id === sel) ?? null;

  if (!Object.keys(s.produtos).length)
    return (
      <AppShell title="📋 Inventário">
        <EmptyData />
      </AppShell>
    );
  if (inv) return <Detalhe inv={inv} voltar={() => setSel(null)} />;

  return (
    <AppShell title="📋 Inventário Cíclico / Geral">
      <NovoInventario onCriar={setSel} />
      <section className="card mt-6">
        <div className="card-head">
          <h2 className="font-bold">Inventários</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="th">Nome</th>
              <th className="th">Tipo</th>
              <th className="th">Criado</th>
              <th className="th text-right">Itens</th>
              <th className="th">Etapa</th>
              <th className="th" />
            </tr>
          </thead>
          <tbody>
            {s.inventarios.length === 0 && (
              <tr>
                <td colSpan={6} className="td py-8 text-center text-muted-foreground">
                  Nenhum inventário ainda.
                </td>
              </tr>
            )}
            {s.inventarios.map((i) => (
              <tr key={i.id} className="border-t">
                <td className="td font-medium">{i.nome}</td>
                <td className="td">{i.tipo === "ciclico" ? "Cíclico" : "Geral"}</td>
                <td className="td font-mono text-xs">{fmtDate(i.criadoEm)}</td>
                <td className="td text-right font-mono">{i.itens.length}</td>
                <td className="td">
                  <span
                    className={`pill ${i.etapa === "finalizado" ? "bg-ok-soft text-ok" : "bg-warning-soft text-warning"}`}
                  >
                    {etapaLabel[i.etapa]}
                  </span>
                </td>
                <td className="td text-right">
                  <button className="btn-secondary py-1 text-xs" onClick={() => setSel(i.id)}>
                    Abrir
                  </button>
                  {i.etapa !== "finalizado" && (
                    <button
                      className="ml-2 text-xs text-muted-foreground hover:text-critical"
                      onClick={() =>
                        confirm("Excluir este inventário? As contagens serão perdidas.") &&
                        excluirInventario(i.id)
                      }
                    >
                      excluir
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}

/** Formulário de criação com os filtros do inventário cíclico. */
function NovoInventario({ onCriar }: { onCriar: (id: string) => void }) {
  const s = useAppState();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<Inventario["tipo"]>("ciclico");
  const [filtro, setFiltro] = useState("A");
  const [categoria, setCategoria] = useState("");
  const [qtd, setQtd] = useState(20);
  const todos = Object.values(s.produtos);
  const cats = [...new Set(todos.map((p) => p.categoria).filter(Boolean))].sort();

  const selecionados: Product[] = useMemo(() => {
    if (tipo === "geral") return todos;
    if (filtro === "A" || filtro === "B" || filtro === "C")
      return todos.filter((p) => p.curva === filtro);
    if (filtro === "criticos") return todos.filter((p) => analyze(p, s.rules).level === "critico");
    if (filtro === "categoria") return todos.filter((p) => p.categoria === categoria);
    if (filtro === "sorteio") return [...todos].sort(() => Math.random() - 0.5).slice(0, qtd);
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, filtro, categoria, qtd, s.produtos]);

  const criar = () => {
    if (!selecionados.length) return alert("Nenhum produto selecionado com esse filtro.");
    if (
      s.inventarios.some((i) => i.etapa !== "finalizado") &&
      !confirm("Já existe inventário em andamento. Criar outro mesmo assim?")
    )
      return;
    onCriar(criarInventario(nome, tipo, selecionados));
  };

  return (
    <section className="card p-5">
      <div className="eyebrow">Novo inventário</div>
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <label className="text-sm">
          <span className="text-muted-foreground">Nome</span>
          <input
            className="input mt-1 w-full"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Cíclico curva A — semana 49"
          />
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Tipo</span>
          <select
            className="input mt-1 w-full"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as Inventario["tipo"])}
          >
            <option value="ciclico">Cíclico (parte do estoque)</option>
            <option value="geral">Geral (todos os produtos)</option>
          </select>
        </label>
        {tipo === "ciclico" && (
          <label className="text-sm">
            <span className="text-muted-foreground">Quais produtos</span>
            <select
              className="input mt-1 w-full"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
            >
              <option value="A">Curva A</option>
              <option value="B">Curva B</option>
              <option value="C">Curva C</option>
              <option value="criticos">Só os 🔴 críticos</option>
              <option value="categoria">Um grupo/categoria</option>
              <option value="sorteio">Sorteio aleatório</option>
            </select>
          </label>
        )}
        {tipo === "ciclico" && filtro === "categoria" && (
          <label className="text-sm">
            <span className="text-muted-foreground">Grupo</span>
            <select
              className="input mt-1 w-full"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
            >
              <option value="">Escolha…</option>
              {cats.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        {tipo === "ciclico" && filtro === "sorteio" && (
          <label className="text-sm">
            <span className="text-muted-foreground">Quantos itens</span>
            <input
              type="number"
              className="input mt-1 w-full"
              value={qtd}
              onChange={(e) => setQtd(Math.max(1, Number(e.target.value)))}
            />
          </label>
        )}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button className="btn-primary" onClick={criar}>
          <Plus className="h-4 w-4" /> Criar inventário
        </button>
        <span className="text-sm text-muted-foreground">
          {fmt(selecionados.length)} produto(s) selecionado(s)
        </span>
      </div>
    </section>
  );
}

/** Tela de um inventário aberto, mudando conforme a etapa. */
function Detalhe({ inv, voltar }: { inv: Inventario; voltar: () => void }) {
  const [q, setQ] = useState("");
  const [bipe, setBipe] = useState("");
  const [msgBipe, setMsgBipe] = useState<{ ok: boolean; texto: string } | null>(null);
  const etapa = inv.etapa;
  const campo = etapa === "contagem1" ? "c1" : etapa === "contagem2" ? "c2" : "final";
  const cega = etapa === "contagem1" || etapa === "contagem2"; // esconde saldo do sistema

  const itens = inv.itens
    .filter((i) => (etapa === "contagem2" ? precisaC2(i) : true))
    .filter(
      (i) =>
        !q ||
        i.codigo.toLowerCase().includes(q.toLowerCase()) ||
        i.nome.toLowerCase().includes(q.toLowerCase()),
    );
  const pendentes = inv.itens
    .filter((i) => (etapa === "contagem2" ? precisaC2(i) : true))
    .filter((i) => i[campo] == null).length;
  const divergentes = inv.itens.filter((i) => i.final != null && i.final !== i.sistema).length;

  const avancar = () => {
    if (
      pendentes > 0 &&
      !confirm(
        `${pendentes} item(ns) sem valor. ${etapa === "conciliacao" ? "Eles ficarão sem ajuste." : "Continuar mesmo assim?"}`,
      )
    )
      return;
    if (
      etapa === "conciliacao" &&
      !confirm(`Finalizar o inventário? ${divergentes} diferença(s) vão virar ajustes pendentes.`)
    )
      return;
    avancarInventario(inv.id);
  };

  const exportar = (pdf = false) => {
    const linhas = inv.itens.map((i) => ({
      Código: i.codigo,
      Produto: i.nome,
      Unidade: i.unidade,
      Sistema: i.sistema,
      "1ª contagem": i.c1 ?? "",
      "2ª contagem": i.c2 ?? "",
      Final: i.final ?? "",
      Diferença: i.final != null ? i.final - i.sistema : "",
    }));
    if (pdf)
      return baixarPdfLista(
        `Inventário ${inv.nome}`,
        linhas,
        `inventario-${inv.nome.replace(/[^\w-]+/g, "_")}`,
        `Etapa: ${inv.etapa}`,
      );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "Inventário");
    XLSX.writeFile(wb, `inventario-${inv.nome.replace(/[^\w-]+/g, "_")}.xlsx`);
  };

  return (
    <AppShell
      title={`📋 ${inv.nome}`}
      actions={
        <>
          <button className="btn-secondary" onClick={() => exportar()}>
            <Download className="h-4 w-4" /> Excel
          </button>
          <button className="btn-secondary" onClick={() => exportar(true)}>
            <Download className="h-4 w-4" /> PDF
          </button>
          <button className="btn-secondary" onClick={voltar}>
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>
        </>
      }
    >
      {/* Linha do tempo das etapas */}
      <ol className="mb-6 flex flex-wrap gap-2 text-xs">
        {ETAPAS.map((e, i) => (
          <li
            key={e}
            className={`rounded-full px-3 py-1 font-medium ${ETAPAS.indexOf(etapa) >= i ? "bg-vinho text-white" : "bg-muted text-muted-foreground"}`}
          >
            {i + 1}. {etapaLabel[e]}
          </li>
        ))}
      </ol>

      {(etapa === "contagem1" || etapa === "contagem2") && (
        <div className="card mb-3 flex flex-wrap items-center gap-3 p-3">
          <input
            className="input w-96 font-mono"
            placeholder="📷 Bipe para somar +1 (ou 150* + bipe)"
            value={bipe}
            onChange={(e) => setBipe(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const mult = separarMultiplicador(bipe);
              const lido = mult ? lerCodigo(mult.codigo) : null;
              const q = mult?.qtd ?? 1;
              setBipe("");
              if (lido?.inativo) {
                setMsgBipe({
                  ok: false,
                  texto: `"${lido.produto.nome}" está inativo no Chronos.`,
                });
                return;
              }
              const item = lido && inv.itens.find((i) => i.codigo === lido.produto.codigo);
              if (!lido || !item) {
                setMsgBipe({
                  ok: false,
                  texto:
                    avisoInativo(bipe) ?? `"${bipe}" não é de um produto deste inventário.`,
                });
                return;
              }
              const emb = normalizarUnid(lido.embalagem ?? item.unidade);
              try {
                const total = contarInventarioEmbalagens(
                  inv.id,
                  item.codigo,
                  campo === "c2" ? "c2" : "c1",
                  { [emb]: q },
                  true,
                );
                setMsgBipe({
                  ok: true,
                  texto: `+${fmt(q, 2)} ${emb} · ${item.nome}${` (contado: ${fmt(total, 2)} ${item.unidade})`}`,
                });
              } catch (err) {
                setMsgBipe({ ok: false, texto: `${item.nome}: ${(err as Error).message}` });
              }
            }}
          />
          {msgBipe && (
            <span
              key={msgBipe.texto}
              className={`mv-toast rounded px-2 py-1 text-sm ${msgBipe.ok ? "bg-ok-soft text-ok" : "bg-critical-soft text-critical"}`}
            >
              {msgBipe.texto}
            </span>
          )}
        </div>
      )}
      {cega && (
        <p className="mb-3 rounded bg-secondary p-3 text-sm">
          👁️‍🗨️ <b>Contagem cega:</b> o saldo do sistema fica escondido até a conciliação. Conte e
          digite o que encontrar.
        </p>
      )}

      <section className="card">
        <div className="card-head">
          <input
            className="input w-72"
            placeholder="🔎 Filtrar item"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <span className="text-sm text-muted-foreground">
            {etapa === "finalizado"
              ? `${divergentes} diferença(s) enviadas para Ajustes`
              : `${pendentes} pendente(s)`}
          </span>
        </div>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className="th">Código</th>
                <th className="th">Produto</th>
                {!cega && <th className="th text-right">Sistema</th>}
                {etapa !== "contagem1" && <th className="th text-right">1ª</th>}
                {(etapa === "conciliacao" || etapa === "finalizado") && (
                  <th className="th text-right">2ª</th>
                )}
                {etapa === "conciliacao" && <th className="th text-right">Sugestão</th>}
                <th className="th text-right">
                  {etapa === "contagem1"
                    ? "1ª contagem"
                    : etapa === "contagem2"
                      ? "2ª contagem"
                      : "Final"}
                </th>
                {!cega && <th className="th text-right">Diferença</th>}
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => {
                const sug = sugestaoFinal(i);
                const dif = i.final != null ? i.final - i.sistema : null;
                return (
                  <tr
                    key={i.codigo}
                    className={`border-t ${etapa === "conciliacao" && i.final == null ? "bg-warning-soft/60" : ""}`}
                  >
                    <td className="td font-mono text-xs">{i.codigo}</td>
                    <td className="td">
                      {i.nome} <span className="text-xs text-muted-foreground">{i.unidade}</span>
                    </td>
                    {!cega && <td className="td text-right font-mono">{fmt(i.sistema, 2)}</td>}
                    {etapa !== "contagem1" && (
                      <td className="td text-right font-mono">{fmt(i.c1, 2)}</td>
                    )}
                    {(etapa === "conciliacao" || etapa === "finalizado") && (
                      <td className="td text-right font-mono">{fmt(i.c2, 2)}</td>
                    )}
                    {etapa === "conciliacao" && (
                      <td className="td text-right font-mono text-muted-foreground">
                        {sug == null ? "decidir" : fmt(sug, 2)}
                      </td>
                    )}
                    <td className="td text-right">
                      {etapa === "finalizado" ? (
                        <span className="font-mono font-semibold">{fmt(i.final, 2)}</span>
                      ) : (campo === "c1" || campo === "c2") &&
                        embalagensDe(i.codigo, i.unidade).length ? (
                        <CampoEmbalagens
                          lista={embalagensDe(i.codigo, i.unidade)}
                          key={`${etapa}:${JSON.stringify(i[campo === "c1" ? "c1Emb" : "c2Emb"] ?? null)}`}
                          valor={i[campo === "c1" ? "c1Emb" : "c2Emb"] ?? null}
                          total={i[campo]}
                          unidade={i.unidade}
                          onChange={(c) => contarInventarioEmbalagens(inv.id, i.codigo, campo, c)}
                        />
                      ) : (
                        <CampoNumero
                          key={etapa}
                          valor={i[campo]}
                          onChange={(v) => contarInventario(inv.id, i.codigo, campo, v)}
                        />
                      )}
                    </td>
                    {!cega && (
                      <td
                        className={`td text-right font-mono font-bold ${dif == null || dif === 0 ? "text-ok" : dif < 0 ? "text-critical" : "text-warning"}`}
                      >
                        {dif == null ? "—" : `${dif > 0 ? "+" : ""}${fmt(dif, 2)}`}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {etapa !== "finalizado" && (
          <div className="flex justify-end border-t p-4">
            <button className="btn-primary" onClick={avancar}>
              {etapa === "contagem1" ? (
                "Encerrar 1ª contagem →"
              ) : etapa === "contagem2" ? (
                "Encerrar 2ª contagem → Conciliação"
              ) : (
                <>
                  <Check className="h-4 w-4" /> Finalizar inventário e gerar ajustes
                </>
              )}
            </button>
          </div>
        )}
      </section>
    </AppShell>
  );
}

/** Embalagens para contar o item (só quando o produto tem mais de uma). */
const embalagensDe = (codigo: string, unidade: string) => {
  const l = embalagensDoProduto(unidade, fichaDe(codigo));
  return l.length > 1 ? l : [];
};

/**
 * Um campo por embalagem do produto (ex.: FD-E · P60 · P30 · P15 · UN).
 * Grava ao sair da linha ou teclar Enter; o app converte para a unidade do sistema.
 */
function CampoEmbalagens({
  lista,
  valor,
  total,
  unidade,
  onChange,
}: {
  lista: EmbalagemProduto[];
  valor: Record<string, number> | null;
  total: number | null;
  unidade: string;
  onChange: (c: Record<string, number> | null) => number | null;
}) {
  const [txt, setTxt] = useState<Record<string, string>>(() =>
    Object.fromEntries(lista.map((e) => [e.unid, valor?.[e.unid] ? String(valor[e.unid]) : ""])),
  );
  const [erro, setErro] = useState("");
  const gravar = () => {
    const preenchidos = Object.entries(txt).filter(([, t]) => t.trim());
    if (!preenchidos.length) {
      if (valor) onChange(null);
      return;
    }
    const c = Object.fromEntries(preenchidos.map(([u, t]) => [u, Number(t.replace(",", "."))]));
    if (Object.values(c).some((x) => !Number.isFinite(x) || x < 0)) {
      setErro("Número inválido");
      return;
    }
    try {
      onChange(c);
      setErro("");
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  return (
    <div
      className="inline-flex flex-col items-end"
      onBlur={(e) => {
        // grava quando o foco sai dos campos da linha
        if (!e.currentTarget.contains(e.relatedTarget as Node)) gravar();
      }}
    >
      <div className="flex gap-1">
        {lista.map(({ unid, fator }) => (
          <label
            key={unid}
            className="flex flex-col items-center text-[10px] text-muted-foreground"
            title={fator ? `1 ${unid} = ${fator} UN` : `Falta informar quantas UN tem 1 ${unid}`}
          >
            {unid}
            <input
              className={`input w-14 px-1 py-1 text-right font-mono ${fator ? "" : "border-warning"}`}
              inputMode="decimal"
              value={txt[unid] ?? ""}
              onChange={(e) => setTxt((x) => ({ ...x, [unid]: e.target.value }))}
              onKeyDown={(e) => e.key === "Enter" && gravar()}
            />
          </label>
        ))}
      </div>
      {erro ? (
        <span className="mt-0.5 max-w-56 text-right text-[10px] text-critical">{erro}</span>
      ) : (
        total != null && (
          <span className="mt-0.5 text-[10px] text-muted-foreground">
            = {fmt(total, 2)} {unidade}
          </span>
        )
      )}
    </div>
  );
}

/** Campo numérico que grava ao sair do campo ou teclar Enter (pula para o próximo). */
function CampoNumero({
  valor,
  onChange,
}: {
  valor: number | null;
  onChange: (v: number | null) => void;
}) {
  const [txt, setTxt] = useState(valor == null ? "" : String(valor));
  const gravar = () => {
    const t = txt.trim().replace(",", ".");
    if (t === "") return onChange(null);
    const n = Number(t);
    if (Number.isFinite(n) && n >= 0) onChange(n);
    else setTxt(valor == null ? "" : String(valor));
  };
  return (
    <input
      className="input w-28 py-1 text-right font-mono"
      inputMode="decimal"
      value={txt}
      onChange={(e) => setTxt(e.target.value)}
      onBlur={gravar}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          gravar();
          // Enter pula para o campo da linha de baixo (agiliza a digitação)
          const inputs = [...document.querySelectorAll<HTMLInputElement>("tbody input")];
          inputs[inputs.indexOf(e.currentTarget) + 1]?.focus();
        }
      }}
    />
  );
}
