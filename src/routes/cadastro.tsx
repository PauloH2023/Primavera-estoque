/**
 * ============================================================================
 * Tela: Estoque mínimo e produtos (cadastro de referência)
 * ----------------------------------------------------------------------------
 * Aqui você mantém atualizada a tabela usada nas Respostas Tarefas:
 *   1. Planilha de ESTOQUE MÍNIMO atualizado
 *   2. Planilha de PRODUTOS NOVOS
 * Cada importação mostra uma PRÉVIA antes de gravar. Nada é apagado.
 * Também dá para editar o mínimo e a classe direto na tabela.
 * ============================================================================
 */
import { aplicarGeral, lerPdfGeral, previaGeral, type ItemGeral } from "@/lib/inventarioGeral";
import { ListaBusca } from "@/components/ListaBusca";
import { Check, Download, FilePenLine, FileUp } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { baixarPdfLista } from "@/lib/pdfPadrao";
import { AppShell } from "@/components/AppShell";
import {
  aplicarCadastro,
  editarReferencia,
  restaurarReferencia,
  useAnaliseDados,
} from "@/lib/analise/dados";
import {
  baixarModelo,
  exportarCadastro,
  lerPlanilhaCadastro,
  previa,
  type Mudanca,
  type TipoCadastro,
} from "@/lib/analise/cadastro";
import { fmt, fmtDate, useAppState, type FichaProduto } from "@/lib/store";
import {
  aplicarFichas,
  baixarModeloGtin,
  gtinValido,
  lerPlanilhaFichas,
  normalizarGtin,
  previaFichas,
  embalagensDoProduto,
  fatorPadrao,
  normalizarUnid,
  salvarFicha,
  type MudancaFicha,
} from "@/lib/fichas";

export const Route = createFileRoute("/cadastro")({
  head: () => ({
    meta: [
      { title: "Estoque mínimo e produtos — Primavera Estoque" },
      {
        name: "description",
        content: "Atualize o estoque mínimo e cadastre produtos novos por planilha.",
      },
    ],
  }),
  component: Cadastro,
});

function Cadastro() {
  const d = useAnaliseDados();
  const [q, setQ] = useState("");
  const [classe, setClasse] = useState("");
  const [filtroFicha, setFiltroFicha] = useState("");
  const [painel, setPainel] = useState<string | null>(null);
  const { fichas, produtos } = useAppState();
  const lista = useMemo(
    () =>
      d.referencia.filter((r) => {
        const f = fichas[r.codigo];
        const saldo = produtos[r.codigo]?.saldo;
        const okFicha =
          !filtroFicha ||
          (filtroFicha === "semGtin" && !f?.codigos.length) ||
          (filtroFicha === "semConversao" &&
            embalagensDoProduto(r.unidade ?? "", f).some((e) => e.fator == null)) ||
          (filtroFicha === "semEndereco" && !f?.endereco) ||
          (filtroFicha === "acimaMax" && f?.maximo != null && saldo != null && saldo > f.maximo);
        return (
          okFicha &&
          (!classe || (classe === "sem" ? r.minimo == null : r.classe === classe)) &&
          (!q ||
            r.codigo.includes(q) ||
            r.nome.toLowerCase().includes(q.toLowerCase()) ||
            (!!f &&
              q.replace(/\D/g, "").length >= 4 &&
              f.codigos.some((c) => c.codigo.includes(q.replace(/\D/g, "")))))
        );
      }),
    [d.referencia, q, classe, filtroFicha, fichas, produtos],
  );
  const semGtin = d.referencia.filter((r) => !fichas[r.codigo]?.codigos.length).length;
  const cont = (c: string) => d.referencia.filter((r) => r.classe === c).length;

  return (
    <AppShell
      title="📚 Estoque mínimo e produtos"
      actions={
        <>
          <button className="btn-secondary" onClick={() => baixarModeloGtin(d.referencia)}>
            <Download className="h-4 w-4" /> Planilha de códigos de barras
          </button>
          <button
            className="btn-secondary"
            onClick={() =>
              baixarPdfLista(
                "Produtos e mínimos",
                lista.map((r) => ({
                  Código: r.codigo,
                  Produto: r.nome,
                  UN: r.unidade ?? "",
                  Classe: r.classe,
                  "Estoque mínimo": r.minimo ?? "",
                  "Códigos de barras": (fichas[r.codigo]?.codigos ?? [])
                    .map((c) => `${c.unid}: ${c.codigo}${c.fator ? ` (${c.fator} UN)` : ""}`)
                    .join(" · "),
                  Endereço: fichas[r.codigo]?.endereco ?? "",
                  Máximo: fichas[r.codigo]?.maximo ?? "",
                })),
                "produtos-e-minimos",
                [
                  q && `Busca: ${q}`,
                  classe && `Classe: ${classe}`,
                  filtroFicha && `Ficha: ${filtroFicha}`,
                ]
                  .filter(Boolean)
                  .join(" · "),
              )
            }
          >
            <Download className="h-4 w-4" /> PDF
          </button>
          <button className="btn-secondary" onClick={() => exportarCadastro(d.referencia)}>
            <Download className="h-4 w-4" /> Exportar cadastro (Excel)
          </button>
          <Link to="/tarefas" className="btn-primary">
            <FilePenLine className="h-4 w-4" /> Ir para Respostas Tarefas
          </Link>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted-foreground">
        Esta é a tabela de estoque mínimo e classe ABC usada em todas as análises (cruzamento sempre
        pelo <b>código</b>). Importe as planilhas atualizadas abaixo: o app mostra o que vai mudar
        antes de gravar e nunca apaga produtos.
      </p>

      <div className="mv-cascata grid gap-4 lg:grid-cols-2">
        <Importar
          tipo="minimo"
          titulo="1. Estoque mínimo atualizado"
          descricao="Atualiza o mínimo (e a classe ABC, se a planilha trouxer) de cada produto."
          colunas="Código · Estoque mínimo · (opcional: Produto, Classe ABC)"
        />
        <Importar
          tipo="novos"
          titulo="2. Produtos novos"
          descricao="Inclui produtos que ainda não estão no cadastro. Produtos em KG e materiais são recusados."
          colunas="Código · Produto · (opcional: Unidade, Grupo, Classe ABC, Estoque mínimo)"
        />
        <ImportarFichas nomes={Object.fromEntries(d.referencia.map((r) => [r.codigo, r.nome]))} />
        <ImportarGeral />
      </div>

      <section className="card mt-6">
        <div className="card-head flex-wrap">
          <div>
            <h2 className="font-bold">Cadastro atual · {fmt(d.referencia.length)} produtos</h2>
            <p className="text-xs text-muted-foreground">
              A: {cont("A")} · B: {cont("B")} · C: {cont("C")} · sem mínimo:{" "}
              {d.referencia.filter((r) => r.minimo == null).length} · sem GTIN: {semGtin} · fonte:{" "}
              {d.referenciaFonte}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="input w-56 py-1"
              placeholder="🔎 Código ou produto"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              className="input py-1"
              value={classe}
              onChange={(e) => setClasse(e.target.value)}
            >
              <option value="">Todas as classes</option>
              <option value="A">Classe A</option>
              <option value="B">Classe B</option>
              <option value="C">Classe C</option>
              <option value="sem">Sem estoque mínimo</option>
            </select>
            <select
              className="input py-1"
              value={filtroFicha}
              onChange={(e) => setFiltroFicha(e.target.value)}
            >
              <option value="">Ficha: todos</option>
              <option value="semGtin">Sem código de barras</option>
              <option value="semConversao">Falta quantas UN (conversão)</option>
              <option value="semEndereco">Sem endereço</option>
              <option value="acimaMax">Acima do máximo</option>
            </select>
          </div>
        </div>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-[1] bg-muted">
              <tr>
                <th className="th">Código</th>
                <th className="th">Produto</th>
                <th className="th">UN</th>
                <th className="th">Classe</th>
                <th className="th text-right">Estoque mínimo</th>
                <th className="th">GTIN</th>
                <th className="th">Endereço</th>
                <th className="th text-right">Máx.</th>
                <th className="th">Origem</th>
                <th className="th">Ficha</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((r) => (
                <tr key={r.codigo} className="border-t">
                  <td className="td font-mono text-xs">{r.codigo}</td>
                  <td className="td">{r.nome}</td>
                  <td className="td text-xs">{r.unidade ?? "—"}</td>
                  <td className="td">
                    <select
                      className="input py-0.5 text-xs"
                      value={r.classe}
                      onChange={(e) =>
                        editarReferencia(r.codigo, { classe: e.target.value as "A" | "B" | "C" })
                      }
                    >
                      <option>A</option>
                      <option>B</option>
                      <option>C</option>
                    </select>
                  </td>
                  <td className="td text-right">
                    <CampoMinimo
                      key={`${r.codigo}:${r.minimo}`}
                      codigo={r.codigo}
                      valor={r.minimo}
                    />
                  </td>
                  <td className="td">
                    <SelosGtin f={fichas[r.codigo]} />
                  </td>
                  <td className="td text-xs">{fichas[r.codigo]?.endereco || "—"}</td>
                  <td className="td text-right font-mono text-xs">
                    {fichas[r.codigo]?.maximo ?? "—"}
                  </td>
                  <td className="td text-xs text-muted-foreground">
                    {r.origem ?? "—"}
                    {r.atualizadoEm && r.origem === "Editado na tela" ? ` (${r.atualizadoEm})` : ""}
                  </td>
                  <td className="td">
                    <button
                      className="btn-secondary py-0.5 text-xs"
                      onClick={() => setPainel(r.codigo)}
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
              {lista.length === 0 && (
                <tr>
                  <td colSpan={10} className="td py-8 text-center text-muted-foreground">
                    Nenhum produto neste filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2">
          <h2 className="font-bold">Histórico de atualizações</h2>
          {d.referenciaLog.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Nenhuma planilha importada ainda. Está valendo a tabela padrão de 23/10/2026.
            </p>
          ) : (
            <table className="mt-2 w-full text-xs">
              <thead className="bg-muted">
                <tr>
                  <th className="th">Data</th>
                  <th className="th">Tipo</th>
                  <th className="th">Arquivo</th>
                  <th className="th text-right">Alterados</th>
                  <th className="th text-right">Novos</th>
                  <th className="th text-right">Recusados</th>
                </tr>
              </thead>
              <tbody>
                {d.referenciaLog.map((l, i) => (
                  <tr key={i} className="border-t">
                    <td className="td font-mono">{fmtDate(l.data)}</td>
                    <td className="td">{l.tipo}</td>
                    <td className="td">{l.arquivo}</td>
                    <td className="td text-right font-mono">{l.alterados}</td>
                    <td className="td text-right font-mono">{l.novos}</td>
                    <td className="td text-right font-mono">{l.recusados}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card p-4 text-sm">
          <h2 className="font-bold">Voltar à tabela padrão</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Desfaz todas as importações e edições e volta aos 127 produtos da tabela de 23/10/2026.
            Antes, exporte o cadastro atual se quiser guardar.
          </p>
          <button
            className="btn-secondary mt-3 py-1 text-xs"
            onClick={() =>
              confirm("Voltar à tabela padrão? As importações e edições serão desfeitas.") &&
              restaurarReferencia()
            }
          >
            Restaurar tabela padrão
          </button>
        </div>
      </section>
      {painel && (
        <PainelFicha
          key={painel}
          codigo={painel}
          nome={d.referencia.find((r) => r.codigo === painel)?.nome ?? ""}
          unidade={
            produtos[painel]?.unidade ??
            d.referencia.find((r) => r.codigo === painel)?.unidade ??
            ""
          }
          onClose={() => setPainel(null)}
        />
      )}
    </AppShell>
  );
}

/** Mostra as embalagens que já têm código de barras. */
function SelosGtin({ f }: { f?: FichaProduto | undefined }) {
  if (!f?.codigos.length) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {f.codigos.map((c) => (
        <span
          key={c.codigo}
          title={`${c.codigo}${c.fator ? ` · 1 ${c.unid} = ${c.fator} UN` : ""}`}
          className={`rounded px-1.5 font-mono text-[10px] font-semibold ${c.fator ? "bg-ok-soft" : "bg-warning-soft"}`}
        >
          {c.unid}
        </span>
      ))}
    </div>
  );
}

type LinhaCod = { codigo: string; unid: string; fator: string };

/** Painel lateral para editar a ficha complementar de um produto. */
function PainelFicha({
  codigo,
  nome,
  unidade,
  onClose,
}: {
  codigo: string;
  nome: string;
  unidade: string;
  onClose: () => void;
}) {
  const { fichas, cadastros } = useAppState();
  const f = fichas[codigo];
  const [cods, setCods] = useState<LinhaCod[]>(
    (f?.codigos ?? []).map((c) => ({
      codigo: c.codigo,
      unid: c.unid,
      fator: c.fator == null ? "" : String(c.fator),
    })),
  );
  const [novoCod, setNovoCod] = useState("");
  const [endereco, setEndereco] = useState(f?.endereco ?? "");
  const [maximo, setMaximo] = useState(f?.maximo == null ? "" : String(f.maximo).replace(".", ","));
  const [obs, setObs] = useState(f?.observacao ?? "");
  const num = (t: string) =>
    t.trim() === "" ? null : Number(t.trim().replace(/\./g, "").replace(",", "."));
  const muda = (i: number, k: keyof LinhaCod, v: string) =>
    setCods((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  // Bipou: entra uma linha nova; a unidade é deduzida pelo padrão do Cronos
  const incluir = () => {
    const c = normalizarGtin(novoCod);
    if (!c) return;
    if (cods.some((x) => normalizarGtin(x.codigo) === c)) return setNovoCod("");
    const unid = c.length === 14 && c.startsWith("9") ? "FD-E" : c.length === 13 ? "UN" : "";
    const fator = f?.conversoes[unid] ?? fatorPadrao(unid);
    setCods((l) => [...l, { codigo: c, unid, fator: fator == null ? "" : String(fator) }]);
    setNovoCod("");
  };
  const salvar = () => {
    try {
      salvarFicha(codigo, {
        codigos: cods.map((c) => ({ codigo: c.codigo, unid: c.unid, fator: num(c.fator) })),
        conversoes: Object.fromEntries(
          cods
            .filter((c) => num(c.fator) !== null && c.unid.trim())
            .map((c) => [normalizarUnid(c.unid), num(c.fator)!]),
        ),
        endereco,
        maximo: num(maximo),
        observacao: obs,
      });
      onClose();
    } catch (e) {
      alert((e as Error).message);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <aside
        className="mv-entrar flex h-full w-full max-w-lg flex-col gap-4 overflow-y-auto bg-card p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-muted-foreground">
              {codigo} · unidade do sistema: {unidade || "—"}
            </div>
            <h2 className="text-lg font-bold text-vinho">{nome}</h2>
          </div>
          <button
            className="text-muted-foreground hover:text-foreground"
            onClick={onClose}
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Códigos de barras (como no Cronos)
          </legend>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase text-muted-foreground">
                <th className="pb-1">Código de barras</th>
                <th className="pb-1">Unid</th>
                <th className="pb-1">Quantas UN</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {cods.map((c, i) => {
                return (
                  <tr key={i}>
                    <td className="pr-1">
                      <input
                        className="input w-full py-1 font-mono text-xs"
                        value={c.codigo}
                        onChange={(e) => muda(i, "codigo", e.target.value)}
                      />
                    </td>
                    <td className="pr-1">
                      <input
                        className="input w-20 py-1 text-xs uppercase"
                        placeholder="UN, P15…"
                        value={c.unid}
                        onChange={(e) => muda(i, "unid", e.target.value)}
                        onBlur={() => {
                          const p = fatorPadrao(c.unid);
                          if (!c.fator && p) muda(i, "fator", String(p));
                        }}
                      />
                    </td>
                    <td className="pr-1">
                      <input
                        className={`input w-20 py-1 text-right font-mono text-xs ${c.fator ? "" : "border-warning"}`}
                        inputMode="decimal"
                        placeholder="?"
                        value={c.fator}
                        onChange={(e) => muda(i, "fator", e.target.value)}
                      />
                    </td>
                    <td className="align-top">
                      <button
                        className="px-1 text-muted-foreground hover:text-critical"
                        title="Remover este código"
                        onClick={() => setCods((l) => l.filter((_, j) => j !== i))}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <input
            className="input w-full py-1 font-mono text-sm"
            placeholder="📷 Bipe ou digite um código e tecle Enter para incluir"
            value={novoCod}
            onChange={(e) => setNovoCod(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && incluir()}
            autoFocus
          />
          <p className="text-xs text-muted-foreground">
            "Quantas UN" = quantas unidades a embalagem contém (UN = 1, P15 = 15, FD-E = conforme a
            tabela de conversão do Cronos). Sem esse número, a contagem por embalagem não converte.
          </p>
        </fieldset>

        <label className="text-sm">
          <span className="text-muted-foreground">Endereço de armazenagem</span>
          <div className="mt-1">
            <ListaBusca
              value={endereco}
              onChange={setEndereco}
              placeholder="Escolha ou digite (cadastre em Cadastros auxiliares)"
              opcoes={cadastros.enderecos
                .filter((x) => x.ativo)
                .map((x) => ({ valor: x.codigo, rotulo: x.codigo, detalhe: x.nome }))}
            />
          </div>
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Estoque máximo (opcional)</span>
          <input
            className="input mt-1 w-full font-mono"
            inputMode="decimal"
            value={maximo}
            onChange={(e) => setMaximo(e.target.value)}
          />
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Observação</span>
          <textarea
            className="input mt-1 w-full"
            rows={2}
            value={obs}
            onChange={(e) => setObs(e.target.value)}
          />
        </label>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={salvar}>
            Salvar
          </button>
          <button className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
        </div>
        {f && f.historico.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Histórico
            </h3>
            <ol className="mt-2 space-y-1 text-xs">
              {[...f.historico].reverse().map((h, i) => (
                <li key={i}>
                  <span className="font-mono">{fmtDate(h.data)}</span> · <b>{h.usuario}</b> ·{" "}
                  {h.acao}
                </li>
              ))}
            </ol>
          </div>
        )}
      </aside>
    </div>
  );
}

/** Importação em lote dos códigos de barras e da tabela de conversão, com prévia. */
function ImportarFichas({ nomes }: { nomes: Record<string, string> }) {
  const { fichas } = useAppState();
  const input = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState("");
  const [muds, setMuds] = useState<MudancaFicha[] | null>(null);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");
  const [inativos, setInativos] = useState(0);

  const ler = async (file: File) => {
    setErro("");
    setFeito("");
    try {
      const { linhas, inativos } = await lerPlanilhaFichas(file);
      setArquivo(file.name);
      setInativos(inativos);
      setMuds(previaFichas(linhas, nomes, fichas));
    } catch (e) {
      setMuds(null);
      setErro((e as Error).message);
    }
  };
  const alterar = muds?.filter((m) => m.tipo === "alterar") ?? [];
  const recusados = muds?.filter((m) => m.tipo === "recusado") ?? [];
  const iguais = muds?.filter((m) => m.tipo === "igual").length ?? 0;

  return (
    <section className="card p-4 lg:col-span-2">
      <h2 className="font-bold">3. Códigos de barras e conversões (em lote)</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Uma linha por código, como na aba <b>Código de Barras</b> do Cronos: <b>Código</b> ·{" "}
        <b>Código de Barras</b> · <b>Unid</b> (opcional: Quantas UN contém). A{" "}
        <b>Tabela de Conversão</b> do Cronos também serve (Código · UM Final · Fator Conversão ou
        Leitura). Sem a coluna Unid, o app deduz: 14 dígitos começando com 9 = FD-E; 13 dígitos =
        UN. Inativos são ignorados aqui e nada é apagado — para a planilha Tabela de Produtos
        Cód. Barras (que mantém os inativos), use a aba <b>Códigos de barras</b>.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void ler(f);
            e.target.value = "";
          }}
        />
        <button className="btn-primary py-1 text-sm" onClick={() => input.current?.click()}>
          <FileUp className="h-4 w-4" /> Escolher planilha
        </button>
      </div>
      {erro && <p className="mt-2 text-sm text-critical">{erro}</p>}
      {feito && <p className="mt-2 text-sm text-ok">{feito}</p>}
      {muds && (
        <div className="mt-3 space-y-2 text-sm">
          <p>
            <b>{arquivo}</b>: {alterar.length} produtos serão atualizados · {iguais} sem mudança ·{" "}
            {inativos} inativos ignorados ·{" "}
            <span className={recusados.length ? "text-critical" : ""}>
              {recusados.length} linhas recusadas
            </span>
          </p>
          {alterar.length > 0 && (
            <div className="max-h-48 overflow-auto rounded border text-xs">
              {alterar.map((m) => (
                <div key={m.codigo} className="border-b px-2 py-1">
                  <b className="font-mono">{m.codigo}</b> {m.nome} ·{" "}
                  {m.tipo === "alterar" && m.campos.join(" · ")}
                </div>
              ))}
            </div>
          )}
          {recusados.length > 0 && (
            <div className="max-h-40 overflow-auto rounded border border-critical/30 text-xs">
              {recusados.map((m, i) => (
                <div key={i} className="border-b px-2 py-1">
                  Linha {m.tipo === "recusado" && m.linha} · <b className="font-mono">{m.codigo}</b>{" "}
                  · {m.tipo === "recusado" && m.motivo}
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <button
              className="btn-primary py-1 text-sm"
              disabled={!alterar.length}
              onClick={() => {
                const n = aplicarFichas(muds, arquivo);
                setMuds(null);
                setFeito(`✓ ${n} produtos atualizados a partir de ${arquivo}.`);
              }}
            >
              Confirmar e gravar
            </button>
            <button className="btn-secondary py-1 text-sm" onClick={() => setMuds(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** 4. Preços e catálogo a partir do PDF "Inventário do Estoque – Geral" do Cronos. */
function ImportarGeral() {
  const s = useAppState();
  const input = useRef<HTMLInputElement>(null);
  const [lido, setLido] = useState<{
    arquivo: string;
    emissao: string | null;
    itens: ItemGeral[];
  } | null>(null);
  const [marcar, setMarcar] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");
  const previa = lido ? previaGeral(lido.itens, s) : null;

  return (
    <section className="card p-4 lg:col-span-2">
      <h2 className="font-bold">4. Preços e catálogo (PDF Inventário do Estoque – Geral)</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        O Geral soma <b>todas as filiais</b>, por isso o saldo dele <b>não</b> é usado (o saldo
        continua vindo do Inventário da filial, na Respostas Tarefas). Daqui o app pega o{" "}
        <b>preço da Tabela</b> de cada produto (preenche o valor de avarias e devoluções) e mostra
        quem está no app mas <b>não aparece no Geral</b> — você escolhe se marca como descontinuado.
      </p>
      <input
        ref={input}
        type="file"
        accept=".pdf"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setErro("");
          setFeito("");
          try {
            const r = await lerPdfGeral(f);
            setLido({ arquivo: f.name, ...r });
            setMarcar([]);
          } catch (er) {
            setLido(null);
            setErro((er as Error).message);
          }
        }}
      />
      <button className="btn-primary mt-3 py-1 text-sm" onClick={() => input.current?.click()}>
        <FileUp className="h-4 w-4" /> Escolher PDF Geral
      </button>
      {erro && <p className="mt-2 text-sm text-critical">{erro}</p>}
      {feito && <p className="mt-2 text-sm text-ok">{feito}</p>}
      {lido && previa && (
        <div className="mt-3 space-y-3 text-sm">
          <p>
            <b>{lido.arquivo}</b>
            {lido.emissao && ` (emissão ${lido.emissao})`}: {lido.itens.length} produtos ativos ·{" "}
            <b>{previa.mudaPreco.length}</b> preço(s) novo(s) ou alterado(s)
          </p>
          {previa.foraDoGeral.length > 0 && (
            <div className="rounded-lg border border-warning/40 bg-warning-soft p-3">
              <p className="font-semibold">
                {previa.foraDoGeral.length} produto(s) do app não aparecem no Geral (podem estar
                descontinuados). Marque os que devem sair de tudo:
              </p>
              <div className="mt-2 max-h-48 space-y-1 overflow-auto text-xs">
                {previa.foraDoGeral.map((p) => (
                  <label key={p.codigo} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={marcar.includes(p.codigo)}
                      onChange={(e) =>
                        setMarcar((m) =>
                          e.target.checked ? [...m, p.codigo] : m.filter((x) => x !== p.codigo),
                        )
                      }
                    />
                    <b className="font-mono">{p.codigo}</b> {p.nome}
                    <span className="text-muted-foreground">· {p.grupo}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {previa.novos.length > 0 && (
            <p className="text-xs text-muted-foreground">
              No Geral e ainda fora do app ({previa.novos.length}):{" "}
              {previa.novos.map((i) => `${i.codigo} ${i.nome}`).join(" · ")}. Entram sozinhos quando
              vierem no Inventário da filial.
            </p>
          )}
          <div className="flex gap-2">
            <button
              className="btn-primary py-1 text-sm"
              onClick={() => {
                if (
                  marcar.length &&
                  !confirm(
                    `Gravar os preços e marcar ${marcar.length} produto(s) como DESCONTINUADO(S)? Eles saem de todas as análises.`,
                  )
                )
                  return;
                const r = aplicarGeral(lido.itens, marcar);
                setLido(null);
                setFeito(
                  `Preços gravados para ${r.precos} produto(s)${r.descontinuados ? ` · ${r.descontinuados} marcado(s) como descontinuado(s)` : ""}.`,
                );
              }}
            >
              <Check className="h-4 w-4" /> Confirmar e gravar
            </button>
            <button className="btn-secondary py-1 text-sm" onClick={() => setLido(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Edição do mínimo direto na tabela (grava ao sair do campo ou Enter). */
function CampoMinimo({ codigo, valor }: { codigo: string; valor: number | null }) {
  const [txt, setTxt] = useState(valor == null ? "" : String(valor).replace(".", ","));
  const gravar = () => {
    const t = txt.trim();
    if (t === "") return valor != null && editarReferencia(codigo, { minimo: null });
    const n = Number(t.replace(/\./g, "").replace(",", "."));
    if (Number.isFinite(n) && n >= 0 && n !== valor) editarReferencia(codigo, { minimo: n });
    else if (!Number.isFinite(n) || n < 0)
      setTxt(valor == null ? "" : String(valor).replace(".", ","));
  };
  return (
    <input
      className="input w-28 py-0.5 text-right font-mono"
      inputMode="decimal"
      placeholder="sem mínimo"
      value={txt}
      onChange={(e) => setTxt(e.target.value)}
      onBlur={gravar}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}

/** Cartão de importação com prévia antes de gravar. */
function Importar({
  tipo,
  titulo,
  descricao,
  colunas,
}: {
  tipo: TipoCadastro;
  titulo: string;
  descricao: string;
  colunas: string;
}) {
  const d = useAnaliseDados();
  const ref = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState("");
  const [muds, setMuds] = useState<Mudanca[] | null>(null);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");

  const ler = async (f: File | undefined) => {
    if (ref.current) ref.current.value = "";
    if (!f) return;
    setErro("");
    setOk("");
    try {
      const { linhas } = await lerPlanilhaCadastro(f);
      if (!linhas.length) throw new Error("Nenhuma linha com código encontrada.");
      setArquivo(f.name);
      setMuds(previa(d.referencia, linhas, tipo, f.name));
    } catch (e) {
      setMuds(null);
      setErro((e as Error).message);
    }
  };

  const n = (t: Mudanca["tipo"]) => muds?.filter((m) => m.tipo === t).length ?? 0;
  const gravar = () => {
    if (!muds) return;
    aplicarCadastro(muds, arquivo, tipo);
    setOk(
      `✅ Gravado: ${n("altera")} alterado(s), ${n("novo")} novo(s). As Respostas Tarefas já usam os valores novos.`,
    );
    setMuds(null);
  };

  return (
    <section className="card p-5">
      <h2 className="text-lg font-bold text-vinho">{titulo}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{descricao}</p>
      <p className="mt-1 text-xs">
        <b>Colunas:</b> {colunas}
      </p>
      <input
        ref={ref}
        type="file"
        accept=".xlsx,.xls,.csv,.ods"
        className="hidden"
        onChange={(e) => ler(e.target.files?.[0])}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => ref.current?.click()}>
          <FileUp className="h-4 w-4" /> Selecionar planilha
        </button>
        <button className="btn-secondary" onClick={() => baixarModelo(tipo)}>
          <Download className="h-4 w-4" /> Baixar modelo
        </button>
      </div>
      {erro && (
        <p className="mv-tremer mt-3 rounded-lg bg-critical-soft p-2 text-sm text-critical">
          ⚠️ {erro}
        </p>
      )}
      {ok && <p className="mv-toast mt-3 rounded-lg bg-ok-soft p-2 text-sm text-ok">{ok}</p>}

      {muds && (
        <div className="mv-entrar mt-4 rounded-xl border bg-background p-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <b className="mr-1 text-sm">Prévia · {arquivo}</b>
            <span className="pill bg-warning-soft text-warning">✏️ {n("altera")} alteram</span>
            <span className="pill bg-ok-soft text-ok">➕ {n("novo")} novos</span>
            <span className="pill bg-muted">= {n("igual")} sem mudança</span>
            <span className="pill bg-critical-soft text-critical">✖ {n("recusado")} recusados</span>
          </div>
          <div className="mt-2 max-h-72 overflow-auto rounded-lg border bg-card">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted">
                <tr>
                  <th className="th">Código</th>
                  <th className="th">Produto</th>
                  <th className="th">O que acontece</th>
                </tr>
              </thead>
              <tbody>
                {muds
                  .filter((m) => m.tipo !== "igual")
                  .map((m, i) => (
                    <tr
                      key={i}
                      className={`border-t ${m.tipo === "recusado" ? "bg-critical-soft/50" : m.tipo === "novo" ? "bg-ok-soft/50" : ""}`}
                    >
                      <td className="td font-mono">{m.codigo}</td>
                      <td className="td">{m.nome || "—"}</td>
                      <td className="td">
                        {m.tipo === "altera" &&
                          m.campos.map((c) => (
                            <div key={c.campo}>
                              {c.campo}: <s className="text-muted-foreground">{c.antes}</s> →{" "}
                              <b>{c.depois}</b>
                            </div>
                          ))}
                        {m.tipo === "novo" && (
                          <span>
                            Novo produto · classe {m.item.classe} · mínimo{" "}
                            {m.item.minimo == null ? "não informado" : fmt(m.item.minimo, 2)}
                          </span>
                        )}
                        {m.tipo === "recusado" && (
                          <span className="text-critical">
                            Linha {m.linha}: {m.motivo}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                {muds.every((m) => m.tipo === "igual") && (
                  <tr>
                    <td colSpan={3} className="td py-4 text-center text-muted-foreground">
                      Tudo igual ao cadastro atual.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex gap-2">
            <button className="btn-primary" disabled={!n("altera") && !n("novo")} onClick={gravar}>
              <Check className="h-4 w-4" /> Gravar {n("altera") + n("novo")} mudança(s)
            </button>
            <button className="btn-secondary" onClick={() => setMuds(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
