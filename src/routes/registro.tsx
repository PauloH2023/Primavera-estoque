/**
 * ============================================================================
 * Tela: Registro do Mês
 * ----------------------------------------------------------------------------
 * Anote à mão tudo o que fez (ex.: "lancei a NF 123 no Chronos") e veja junto
 * o que o app já registrou sozinho (ajustes, pallets, conferências,
 * inventários e importações). No fim do mês, baixe em PDF ou Excel.
 *
 * Nada é apagado: anotação errada é CANCELADA com motivo (fica no histórico).
 * ============================================================================
 */
import { Download, Plus } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { acharProduto, lerComMultiplicador } from "@/lib/operacao";
import {
  alternarSituacao,
  atividadesDoMes,
  baixarExcelMes,
  baixarPdfMes,
  cancelarRegistro,
  criarRegistro,
  dataBr,
  editarRegistro,
  hoje,
  mesAtual,
  nomeMes,
  reabrirRegistro,
  resumoPorTipo,
  type Atividade,
  type DadosRegistro,
} from "@/lib/registro";
import {
  fmt,
  TIPOS_REGISTRO,
  useAppState,
  type RegistroManual,
  type TipoRegistro,
} from "@/lib/store";

export const Route = createFileRoute("/registro")({
  head: () => ({
    meta: [
      { title: "Registro do Mês — Primavera Estoque" },
      {
        name: "description",
        content: "Anotações manuais e atividades do mês, com download em PDF e Excel.",
      },
    ],
  }),
  component: Registro,
});

const vazio = (): DadosRegistro => ({
  data: hoje(),
  tipo: "Lançamento no Chronos",
  codigo: "",
  produto: "",
  unidade: "",
  quantidade: null,
  documento: "",
  descricao: "",
  situacao: "feito",
});

function Registro() {
  const s = useAppState();
  const [mes, setMes] = useState(mesAtual());
  const [form, setForm] = useState<{ id: string | null } | null>(null);
  const [filtroTipo, setFiltroTipo] = useState<TipoRegistro | "">("");
  const [filtroOrigem, setFiltroOrigem] = useState<"" | "manual" | "automatico">("");
  const [verCancelados, setVerCancelados] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);

  const todas = useMemo(() => atividadesDoMes(s, mes), [s, mes]);
  const resumo = useMemo(() => resumoPorTipo(todas), [todas]);
  const lista = todas.filter(
    (a) =>
      (!filtroTipo || a.tipo === filtroTipo) &&
      (!filtroOrigem || a.origem === filtroOrigem) &&
      (verCancelados || a.situacao !== "cancelado"),
  );
  const validas = todas.filter((a) => a.situacao !== "cancelado");
  const pendentes = validas.filter((a) => a.situacao === "pendente").length;
  const manuais = validas.filter((a) => a.origem === "manual").length;
  const registroEditado = form?.id ? s.registros.find((r) => r.id === form.id) : undefined;

  return (
    <AppShell
      title="📅 Registro do Mês"
      actions={
        <>
          <button className="btn-secondary" onClick={() => baixarExcelMes(s, mes)}>
            <Download className="h-4 w-4" /> Excel do mês
          </button>
          <button className="btn-secondary" onClick={() => baixarPdfMes(s, mes)}>
            <Download className="h-4 w-4" /> PDF do mês
          </button>
          <button className="btn-primary" onClick={() => setForm(form ? null : { id: null })}>
            <Plus className="h-4 w-4" /> Nova anotação
          </button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <label className="text-sm">
          <span className="text-muted-foreground">Mês</span>
          <input
            type="month"
            className="input mt-1 block"
            value={mes}
            onChange={(e) => e.target.value && setMes(e.target.value)}
          />
        </label>
        <p className="text-sm text-muted-foreground">
          <b className="text-foreground">{nomeMes(mes)}</b> · {validas.length} atividades ·{" "}
          {manuais} anotadas à mão · {pendentes} pendentes
        </p>
      </div>

      {form && (
        <FormRegistro
          key={form.id ?? "novo"}
          inicial={registroEditado}
          onDone={() => setForm(null)}
        />
      )}

      {resumo.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {resumo.map((r) => (
            <button
              key={r.tipo}
              onClick={() => setFiltroTipo(filtroTipo === r.tipo ? "" : r.tipo)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${filtroTipo === r.tipo ? "bg-vinho text-white" : "border bg-card hover:bg-muted"}`}
            >
              {r.tipo} <span className="ml-1 font-mono">{r.total}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <select
          className="input py-1"
          value={filtroOrigem}
          onChange={(e) => setFiltroOrigem(e.target.value as typeof filtroOrigem)}
        >
          <option value="">Manuais e automáticas</option>
          <option value="manual">Só anotadas à mão</option>
          <option value="automatico">Só registradas pelo app</option>
        </select>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={verCancelados}
            onChange={(e) => setVerCancelados(e.target.checked)}
          />
          Mostrar canceladas
        </label>
      </div>

      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="th">Data</th>
              <th className="th">Tipo</th>
              <th className="th">Produto</th>
              <th className="th text-right">Qtd.</th>
              <th className="th">Documento</th>
              <th className="th">Descrição</th>
              <th className="th">Situação</th>
              <th className="th">Ação</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <tr>
                <td colSpan={8} className="td py-10 text-center text-muted-foreground">
                  Nada registrado neste mês. Use <b>➕ Nova anotação</b> para começar.
                </td>
              </tr>
            )}
            {lista.map((a) => (
              <Linha
                key={a.id}
                a={a}
                registro={
                  a.origem === "manual" ? s.registros.find((r) => r.id === a.id) : undefined
                }
                aberto={aberto === a.id}
                onToggle={() => setAberto(aberto === a.id ? null : a.id)}
                onEditar={() => setForm({ id: a.id })}
              />
            ))}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}

function Linha({
  a,
  registro,
  aberto,
  onToggle,
  onEditar,
}: {
  a: Atividade;
  registro?: RegistroManual | undefined;
  aberto: boolean;
  onToggle: () => void;
  onEditar: () => void;
}) {
  const cancelado = a.situacao === "cancelado";
  return (
    <>
      <tr className={`border-t align-top ${cancelado ? "opacity-50 line-through" : ""}`}>
        <td className="td whitespace-nowrap font-mono text-xs">{dataBr(a.data)}</td>
        <td className="td text-xs">
          <div className="font-medium">{a.tipo}</div>
          <div className="text-muted-foreground">
            {a.origem === "manual" ? "✍️ manual" : "🤖 app"}
          </div>
        </td>
        <td className="td text-xs">
          {a.produto || "—"}
          {a.codigo && <div className="font-mono text-muted-foreground">{a.codigo}</div>}
        </td>
        <td className="td whitespace-nowrap text-right font-mono text-xs">
          {a.quantidade === null ? "—" : fmt(a.quantidade, 2)} {a.unidade}
        </td>
        <td className="td text-xs">{a.documento || "—"}</td>
        <td className="td max-w-xs text-xs">{a.descricao || "—"}</td>
        <td className="td text-xs">
          <span
            className={`rounded px-2 py-0.5 font-semibold ${a.situacao === "pendente" ? "bg-warning-soft" : a.situacao === "feito" ? "bg-ok-soft" : "bg-muted"}`}
          >
            {a.situacao === "feito"
              ? "Feito"
              : a.situacao === "pendente"
                ? "Pendente"
                : "Cancelado"}
          </span>
        </td>
        <td className="td">
          {registro ? (
            <div className="flex flex-col gap-1">
              {!cancelado && (
                <>
                  <button
                    className="btn-secondary py-1 text-xs"
                    onClick={() => alternarSituacao(registro.id)}
                  >
                    {registro.situacao === "feito" ? "Marcar pendente" : "Marcar feito"}
                  </button>
                  <button className="btn-secondary py-1 text-xs" onClick={onEditar}>
                    Editar
                  </button>
                  <button
                    className="btn-secondary py-1 text-xs"
                    onClick={() => {
                      const m = prompt("Por que cancelar esta anotação?");
                      if (m && m.trim()) cancelarRegistro(registro.id, m);
                    }}
                  >
                    Cancelar
                  </button>
                </>
              )}
              {cancelado && (
                <button
                  className="btn-secondary py-1 text-xs"
                  onClick={() => reabrirRegistro(registro.id)}
                >
                  Reabrir
                </button>
              )}
              <button
                className="text-left text-xs text-muted-foreground underline"
                onClick={onToggle}
              >
                {aberto ? "ocultar histórico" : "histórico"}
              </button>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">automático</span>
          )}
        </td>
      </tr>
      {aberto && registro && (
        <tr className="bg-muted/50">
          <td colSpan={8} className="px-6 py-3">
            <ol className="space-y-1 text-xs">
              {registro.historico.map((h, i) => (
                <li key={i}>
                  <span className="font-mono">{dataBr(h.data)}</span> · <b>{h.usuario}</b> ·{" "}
                  {h.acao}
                </li>
              ))}
            </ol>
          </td>
        </tr>
      )}
    </>
  );
}

/** Formulário de anotação (nova ou edição). */
function FormRegistro({
  inicial,
  onDone,
}: {
  inicial?: RegistroManual | undefined;
  onDone: () => void;
}) {
  const [d, setD] = useState<DadosRegistro>(() =>
    inicial
      ? {
          data: inicial.data,
          tipo: inicial.tipo,
          codigo: inicial.codigo,
          produto: inicial.produto,
          unidade: inicial.unidade,
          quantidade: inicial.quantidade,
          documento: inicial.documento,
          descricao: inicial.descricao,
          situacao: inicial.situacao === "cancelado" ? "pendente" : inicial.situacao,
        }
      : vazio(),
  );
  const [qtd, setQtd] = useState(
    inicial?.quantidade === null || !inicial ? "" : String(inicial.quantidade),
  );
  const up = <K extends keyof DadosRegistro>(k: K, v: DadosRegistro[K]) =>
    setD((x) => ({ ...x, [k]: v }));

  // Ao digitar ou bipar o código, completa produto e unidade se o produto existir
  const buscarProduto = (codigo: string) => {
    const p = acharProduto(codigo);
    setD((x) => ({
      ...x,
      codigo,
      produto: p ? p.nome : x.produto,
      unidade: p ? p.unidade : x.unidade,
    }));
  };

  // "150*" + bipe: preenche produto e quantidade (convertida para a unidade do sistema)
  const multiplicar = () => {
    const r = lerComMultiplicador(d.codigo);
    if (!r) return;
    if (r.erro !== null) return alert(r.erro);
    setD((x) => ({
      ...x,
      codigo: r.produto.codigo,
      produto: r.produto.nome,
      unidade: r.produto.unidade,
    }));
    setQtd(String(r.qtdSistema).replace(".", ","));
  };

  const salvar = (continuar: boolean) => {
    const texto = qtd.trim().replace(",", ".");
    const quantidade = texto === "" ? null : Number(texto);
    if (quantidade !== null && !Number.isFinite(quantidade))
      return alert("A quantidade precisa ser um número.");
    const dados = { ...d, quantidade };
    try {
      if (inicial) editarRegistro(inicial.id, dados);
      else criarRegistro(dados);
    } catch (e) {
      return alert((e as Error).message);
    }
    if (continuar && !inicial) {
      setD({ ...vazio(), data: d.data, tipo: d.tipo });
      setQtd("");
    } else onDone();
  };

  return (
    <section className="card mb-6 grid gap-3 p-5 md:grid-cols-4">
      <h2 className="font-semibold md:col-span-4">
        {inicial ? "✏️ Editar anotação" : "➕ Nova anotação"}
      </h2>
      <label className="text-sm">
        <span className="text-muted-foreground">Data</span>
        <input
          type="date"
          className="input mt-1 w-full"
          value={d.data}
          onChange={(e) => up("data", e.target.value)}
        />
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Tipo</span>
        <select
          className="input mt-1 w-full"
          value={d.tipo}
          onChange={(e) => up("tipo", e.target.value as TipoRegistro)}
        >
          {TIPOS_REGISTRO.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Código do produto (opcional, pode bipar)</span>
        <input
          className="input mt-1 w-full font-mono"
          value={d.codigo}
          onChange={(e) => buscarProduto(e.target.value)}
          onBlur={multiplicar}
          onKeyDown={(e) => e.key === "Enter" && multiplicar()}
          placeholder="ou 150* + bipe"
          autoFocus
        />
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Produto</span>
        <input
          className="input mt-1 w-full"
          value={d.produto}
          onChange={(e) => up("produto", e.target.value)}
        />
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Quantidade (opcional)</span>
        <input
          className="input mt-1 w-full font-mono"
          value={qtd}
          onChange={(e) => setQtd(e.target.value)}
        />
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Unidade</span>
        <input
          className="input mt-1 w-full"
          value={d.unidade}
          onChange={(e) => up("unidade", e.target.value)}
        />
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Documento (NF, pedido, nº lançamento)</span>
        <input
          className="input mt-1 w-full"
          value={d.documento}
          onChange={(e) => up("documento", e.target.value)}
        />
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Situação</span>
        <select
          className="input mt-1 w-full"
          value={d.situacao}
          onChange={(e) => up("situacao", e.target.value as DadosRegistro["situacao"])}
        >
          <option value="feito">Feito</option>
          <option value="pendente">Pendente</option>
        </select>
      </label>
      <label className="text-sm md:col-span-4">
        <span className="text-muted-foreground">Descrição (o que foi feito)</span>
        <textarea
          className="input mt-1 w-full"
          rows={2}
          value={d.descricao}
          onChange={(e) => up("descricao", e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2 md:col-span-4">
        <button className="btn-primary" onClick={() => salvar(false)}>
          {inicial ? "Salvar alteração" : "Salvar"}
        </button>
        {!inicial && (
          <button className="btn-secondary" onClick={() => salvar(true)}>
            Salvar e anotar outra
          </button>
        )}
        <button className="btn-secondary" onClick={onDone}>
          Fechar
        </button>
      </div>
    </section>
  );
}
