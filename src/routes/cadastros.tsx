/**
 * ============================================================================
 * Tela: Cadastros auxiliares
 * ----------------------------------------------------------------------------
 * Listas usadas nos formulários do app (lista suspensa, sem redigitar):
 * endereços, clientes, motoristas, rotas, motivos de devolução, tipos e
 * origens de avaria. Nada é apagado: o item fica INATIVO e some das listas.
 * ============================================================================
 */
import { Download, FileUp, Plus } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { baixarPdfLista } from "@/lib/pdfPadrao";
import { aplicarBase, lerBaseProdutos, type PreviaBase } from "@/lib/baseProdutos";
import { AppShell } from "@/components/AppShell";
import {
  alternarAtivo,
  aplicarLista,
  criarItem,
  editarItem,
  exportarLista,
  INFO_LISTA,
  lerPlanilhaLista,
  type DadosItem,
  type previaLista,
} from "@/lib/cadastros";
import { fmtDate, LISTAS_AUX, useAppState, type ItemAux, type ListaAux } from "@/lib/store";

export const Route = createFileRoute("/cadastros")({
  head: () => ({
    meta: [
      { title: "Cadastros auxiliares — Primavera Estoque" },
      {
        name: "description",
        content: "Endereços, clientes, motoristas, rotas e motivos usados nos formulários.",
      },
    ],
  }),
  component: Cadastros,
});

function Cadastros() {
  const s = useAppState();
  const [lista, setLista] = useState<ListaAux>("enderecos");
  const [q, setQ] = useState("");
  const [verInativos, setVerInativos] = useState(false);
  const [form, setForm] = useState<{ id: string | null } | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const info = INFO_LISTA[lista];
  const itens = useMemo(
    () =>
      s.cadastros[lista]
        .filter((i) => verInativos || i.ativo)
        .filter(
          (i) => !q || `${i.codigo} ${i.nome} ${i.detalhe}`.toLowerCase().includes(q.toLowerCase()),
        )
        .sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })),
    [s.cadastros, lista, q, verInativos],
  );
  const editado = form?.id ? s.cadastros[lista].find((i) => i.id === form.id) : undefined;

  return (
    <AppShell
      title="🗂️ Cadastros auxiliares"
      actions={
        <>
          <button className="btn-secondary" onClick={() => exportarLista(lista)}>
            <Download className="h-4 w-4" /> Exportar
          </button>
          <button
            className="btn-secondary"
            onClick={() =>
              baixarPdfLista(
                info.titulo,
                itens.map((i) => ({
                  [info.codigo.split(" (")[0]!]: i.codigo,
                  [info.nome.split(" (")[0]!]: i.nome,
                  [info.detalhe.split(" (")[0]!]: i.detalhe,
                  Situação: i.ativo ? "Ativo" : "Inativo",
                })),
                lista,
                q ? `Busca: ${q}` : "",
              )
            }
          >
            <Download className="h-4 w-4" /> PDF
          </button>
          <ImportarLista key={lista} lista={lista} />
          <ImportarBaseProdutos />
          <button className="btn-primary" onClick={() => setForm(form ? null : { id: null })}>
            <Plus className="h-4 w-4" /> Novo cadastro
          </button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {LISTAS_AUX.map((l) => (
          <button
            key={l}
            onClick={() => {
              setLista(l);
              setForm(null);
              setQ("");
            }}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${lista === l ? "bg-vinho text-white" : "border bg-card hover:bg-muted"}`}
          >
            {INFO_LISTA[l].icone} {INFO_LISTA[l].titulo}{" "}
            <span className="ml-1 font-mono">{s.cadastros[l].filter((i) => i.ativo).length}</span>
          </button>
        ))}
      </div>

      {form && (
        <FormItem
          key={`${lista}:${form.id ?? "novo"}`}
          lista={lista}
          inicial={editado}
          onDone={() => setForm(null)}
        />
      )}

      <section className="card">
        <div className="card-head flex-wrap">
          <h2 className="font-bold">
            {info.titulo} · {itens.length}
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <input
              className="input w-64 py-1"
              placeholder="🔎 Pesquisar"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={verInativos}
                onChange={(e) => setVerInativos(e.target.checked)}
              />
              Mostrar inativos
            </label>
          </div>
        </div>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className="th">{info.codigo.split(" (")[0]}</th>
                <th className="th">{info.nome.split(" (")[0]}</th>
                <th className="th">{info.detalhe.split(" (")[0]}</th>
                <th className="th">Situação</th>
                <th className="th">Ação</th>
              </tr>
            </thead>
            <tbody>
              {itens.length === 0 && (
                <tr>
                  <td colSpan={5} className="td py-10 text-center text-muted-foreground">
                    Nada cadastrado. Use <b>➕ Novo cadastro</b> ou importe PDF, Excel ou CSV.
                  </td>
                </tr>
              )}
              {itens.map((i) => (
                <Linha
                  key={i.id}
                  i={i}
                  aberto={aberto === i.id}
                  onToggle={() => setAberto(aberto === i.id ? null : i.id)}
                  onEditar={() => setForm({ id: i.id })}
                  onAtivo={() => {
                    if (i.ativo) {
                      const m = prompt(`Inativar "${i.nome}"? Informe o motivo:`);
                      if (m === null) return;
                      alternarAtivo(lista, i.id, m.trim());
                    } else alternarAtivo(lista, i.id);
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}

function Linha({
  i,
  aberto,
  onToggle,
  onEditar,
  onAtivo,
}: {
  i: ItemAux;
  aberto: boolean;
  onToggle: () => void;
  onEditar: () => void;
  onAtivo: () => void;
}) {
  return (
    <>
      <tr className={`border-t ${i.ativo ? "" : "opacity-50"}`}>
        <td className="td font-mono text-xs">{i.codigo}</td>
        <td className="td">{i.nome}</td>
        <td className="td text-xs text-muted-foreground">{i.detalhe || "—"}</td>
        <td className="td text-xs">
          <span
            className={`rounded px-2 py-0.5 font-semibold ${i.ativo ? "bg-ok-soft" : "bg-muted"}`}
          >
            {i.ativo ? "Ativo" : "Inativo"}
          </span>
        </td>
        <td className="td">
          <div className="flex flex-wrap gap-1">
            {i.ativo && (
              <button className="btn-secondary py-0.5 text-xs" onClick={onEditar}>
                Editar
              </button>
            )}
            <button className="btn-secondary py-0.5 text-xs" onClick={onAtivo}>
              {i.ativo ? "Inativar" : "Reativar"}
            </button>
            {i.historico.length > 0 && (
              <button className="text-xs text-muted-foreground underline" onClick={onToggle}>
                {aberto ? "ocultar histórico" : "histórico"}
              </button>
            )}
          </div>
        </td>
      </tr>
      {aberto && (
        <tr className="bg-muted/50">
          <td colSpan={5} className="px-6 py-3">
            <ol className="space-y-1 text-xs">
              {i.historico.map((h, k) => (
                <li key={k}>
                  <span className="font-mono">{fmtDate(h.data)}</span> · <b>{h.usuario}</b> ·{" "}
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

function FormItem({
  lista,
  inicial,
  onDone,
}: {
  lista: ListaAux;
  inicial?: ItemAux | undefined;
  onDone: () => void;
}) {
  const info = INFO_LISTA[lista];
  const [d, setD] = useState<DadosItem>({
    codigo: inicial?.codigo ?? "",
    nome: inicial?.nome ?? "",
    detalhe: inicial?.detalhe ?? "",
  });
  const [erro, setErro] = useState("");
  const salvar = (continuar: boolean) => {
    try {
      if (inicial) editarItem(lista, inicial.id, d);
      else criarItem(lista, d);
      setErro("");
      if (continuar && !inicial) setD({ codigo: "", nome: "", detalhe: "" });
      else onDone();
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  return (
    <section className="card mb-6 grid gap-3 p-5 md:grid-cols-3">
      <h2 className="font-semibold md:col-span-3">
        {inicial ? "✏️ Editar" : "➕ Novo"} · {info.titulo}
      </h2>
      {(["codigo", "nome", "detalhe"] as const).map((k) => (
        <label key={k} className="text-sm">
          <span className="text-muted-foreground">
            {info[k]}
            {k !== "detalhe" && <span className="text-critical"> *</span>}
          </span>
          <input
            className={`input mt-1 w-full ${k === "codigo" ? "font-mono uppercase" : ""}`}
            value={d[k]}
            onChange={(e) => setD((x) => ({ ...x, [k]: e.target.value }))}
            onKeyDown={(e) => e.key === "Enter" && salvar(true)}
            autoFocus={k === "codigo"}
          />
        </label>
      ))}
      {erro && <p className="text-sm text-critical md:col-span-3">{erro}</p>}
      <div className="flex flex-wrap gap-2 md:col-span-3">
        <button className="btn-primary" onClick={() => salvar(false)}>
          Salvar
        </button>
        {!inicial && (
          <button className="btn-secondary" onClick={() => salvar(true)}>
            Salvar e cadastrar outro
          </button>
        )}
        <button className="btn-secondary" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

/** Importa a planilha "Grid de Produto" do Cronos: nomes, grupos, preços e códigos de barras. */
function ImportarBaseProdutos() {
  const input = useRef<HTMLInputElement>(null);
  const ler = async (file: File) => {
    let p: PreviaBase;
    try {
      p = await lerBaseProdutos(file);
    } catch (e) {
      alert((e as Error).message);
      return;
    }
    const texto =
      `${file.name}\n\n${p.novos.length} produtos novos · ${p.atualizados.length} atualizados · ${Object.keys(p.barras).length} códigos de barras` +
      `\n${p.fora} fora (matéria-prima, consumo, serviço, imobilizado) · ${p.recusados.length} recusados` +
      (p.recusados.length ? `\n\n${p.recusados.slice(0, 10).join("\n")}` : "") +
      "\n\nO saldo dos produtos que já existem não muda. Produtos em KG ficam de fora. Nada será apagado. Confirmar?";
    if (confirm(texto)) {
      aplicarBase(p);
      alert("Base de produtos atualizada. A busca por nome já encontra esses produtos.");
    }
  };
  return (
    <>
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
      <button className="btn-secondary" onClick={() => input.current?.click()}>
        <FileUp className="h-4 w-4" /> Base de produtos
      </button>
    </>
  );
}

/** Botão de importar planilha (Código · Descrição · Detalhe), com prévia por confirmação. */
function ImportarLista({ lista }: { lista: ListaAux }) {
  const input = useRef<HTMLInputElement>(null);
  const ler = async (file: File) => {
    let p: ReturnType<typeof previaLista>;
    try {
      p = await lerPlanilhaLista(lista, file);
    } catch (e) {
      alert((e as Error).message);
      return;
    }
    const texto =
      `${file.name}\n\n${p.novos.length} novos · ${p.atualizados.length} atualizados · ${p.recusados.length} recusados${p.inativos ? ` (${p.inativos} inativos no Cronos entram como inativos)` : ""}` +
      (p.recusados.length ? `\n\n${p.recusados.slice(0, 10).join("\n")}` : "") +
      "\n\nNada será apagado. Confirmar?";
    if (!p.novos.length && !p.atualizados.length)
      return alert(`${texto.split("\n\nNada")[0]}\n\nNada para gravar.`);
    if (confirm(texto)) aplicarLista(lista, p);
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".pdf,.xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void ler(f);
          e.target.value = "";
        }}
      />
      <button className="btn-secondary" onClick={() => input.current?.click()}>
        <FileUp className="h-4 w-4" /> Importar PDF / Excel
      </button>
    </>
  );
}
