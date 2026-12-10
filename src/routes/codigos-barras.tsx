/**
 * ============================================================================
 * Tela: Códigos de barras
 * ----------------------------------------------------------------------------
 * Todos os códigos de barras dos produtos (um por embalagem: UN, P15, FD-E...),
 * com busca, importação da "Tabela de Produtos Cód. Barras" do Cronos e
 * formulário para adicionar/editar códigos. Produtos inativos continuam com
 * o código registrado, mas não aparecem nas buscas de novos lançamentos
 * (bipar o código deles avisa que está inativo).
 * ============================================================================
 */
import { Download, FileUp, Pencil, Plus, ScanBarcode } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { CampoProduto } from "@/components/CampoProduto";
import {
  aplicarTabelaBarras,
  baixarModeloGtin,
  codigoAceito,
  deduzirUnid,
  fatorPadrao,
  fichaDe,
  lerPlanilhaTabelaBarras,
  normalizarGtin,
  normalizarUnid,
  previaTabelaBarras,
  salvarFicha,
  type PreviaTabelaBarras,
} from "@/lib/fichas";
import { ehKg } from "@/lib/elegivel";
import { fmtDate, produtoInativo, setState, useAppState } from "@/lib/store";

export const Route = createFileRoute("/codigos-barras")({
  head: () => ({
    meta: [
      { title: "Códigos de barras — Primavera Estoque" },
      {
        name: "description",
        content:
          "Códigos de barras dos produtos, importação da planilha do Cronos e cadastro manual.",
      },
    ],
  }),
  component: CodigosBarras,
});

type Linha = {
  codigo: string;
  nome: string;
  semCadastro: boolean;
  inativo: boolean;
  barras: { codigo: string; unid: string; fator: number | null }[];
};

function CodigosBarras() {
  const s = useAppState();
  const [q, setQ] = useState("");
  const [verInativos, setVerInativos] = useState(false);
  const [soSemCodigo, setSoSemCodigo] = useState(false);
  const [form, setForm] = useState<{ codigo: string; barrasAntigo: string | null } | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);

  const linhas = useMemo<Linha[]>(() => {
    const mapa = new Map<string, Linha>();
    for (const [codigo, p] of Object.entries(s.produtos)) {
      mapa.set(codigo, {
        codigo,
        nome: p.nome,
        semCadastro: false,
        inativo: produtoInativo(codigo),
        barras: (s.fichas[codigo]?.codigos ?? []).map((c) => ({ ...c })),
      });
    }
    // Fichas de produtos que ainda não estão no cadastro (o código foi
    // importado, mas o produto não veio no Inventário/Grid)
    for (const [codigo, f] of Object.entries(s.fichas)) {
      if (!mapa.has(codigo)) {
        mapa.set(codigo, {
          codigo,
          nome: "— sem cadastro",
          semCadastro: true,
          inativo: produtoInativo(codigo),
          barras: f.codigos.map((c) => ({ ...c })),
        });
      }
    }
    const termo = q.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, "");
    return [...mapa.values()]
      .filter((l) => verInativos || !l.inativo)
      .filter((l) => !soSemCodigo || l.barras.length === 0)
      .filter(
        (l) =>
          !termo ||
          l.codigo.toLowerCase().includes(termo) ||
          l.nome.toLowerCase().includes(termo) ||
          (digitos.length >= 3 && l.barras.some((b) => b.codigo.includes(digitos))),
      )
      .sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
  }, [s.produtos, s.fichas, q, verInativos, soSemCodigo]);

  const nComCodigo = Object.values(s.fichas).filter((f) => f.codigos.length > 0).length;
  const nSemCodigo = Object.keys(s.produtos).filter(
    (c) => !(s.fichas[c]?.codigos.length ?? 0),
  ).length;

  const alternarInativo = (l: Linha) => {
    if (!l.inativo) {
      if (
        !confirm(
          `Inativar "${l.nome}"?\n\nO código de barras continua registrado, mas o produto some das buscas de novos lançamentos e a bipagem avisa que está inativo.`,
        )
      )
        return;
    }
    setState((st) => ({
      ...st,
      inativos: l.inativo
        ? st.inativos.filter((c) => c !== l.codigo)
        : [...st.inativos, l.codigo],
    }));
  };

  return (
    <AppShell
      title="📷 Códigos de barras"
      actions={
        <>
          <button
            className="btn-secondary"
            onClick={() =>
              baixarModeloGtin(
                Object.values(s.produtos).sort((a, b) =>
                  a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
                ),
              )
            }
          >
            <Download className="h-4 w-4" /> Modelo
          </button>
          <ImportarTabela />
          <button className="btn-primary" onClick={() => setForm({ codigo: "", barrasAntigo: null })}>
            <Plus className="h-4 w-4" /> Novo código
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted-foreground">
        <ScanBarcode className="mr-1 inline h-4 w-4" />
        {nComCodigo} produtos com código · {nSemCodigo} sem código · {s.inativos.length} inativos.
        Bipar um código acha o produto nas telas de lançamento; produto inativo não entra em
        novos lançamentos. A planilha do Cronos é só para os códigos — o estoque continua vindo
        do Inventário/Grid.
      </p>

      {form && (
        <FormCodigo key={`${form.codigo}:${form.barrasAntigo ?? "novo"}`} inicial={form} onDone={() => setForm(null)} />
      )}

      <section className="card">
        <div className="card-head flex-wrap">
          <h2 className="font-bold">Produtos · {linhas.length}</h2>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <input
              className="input w-64 py-1"
              placeholder="🔎 Código, nome ou código de barras"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={soSemCodigo}
                onChange={(e) => setSoSemCodigo(e.target.checked)}
              />
              Somente sem código
            </label>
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
                <th className="th">Código</th>
                <th className="th">Produto</th>
                <th className="th">Código de barras</th>
                <th className="th">Situação</th>
                <th className="th">Ação</th>
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 && (
                <tr>
                  <td colSpan={5} className="td py-10 text-center text-muted-foreground">
                    Nenhum produto com esse filtro. Use <b>➕ Novo código</b> ou{" "}
                    <b>Importar planilha</b> com a Tabela de Produtos Cód. Barras do Cronos.
                  </td>
                </tr>
              )}
              {linhas.map((l) => (
                <LinhaTabela
                  key={l.codigo}
                  l={l}
                  aberto={aberto === l.codigo}
                  onToggle={() => setAberto(aberto === l.codigo ? null : l.codigo)}
                  onEditar={(barras) => setForm({ codigo: l.codigo, barrasAntigo: barras })}
                  onNovo={() => setForm({ codigo: l.codigo, barrasAntigo: null })}
                  onAtivo={() => alternarInativo(l)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}

function LinhaTabela({
  l,
  aberto,
  onToggle,
  onEditar,
  onNovo,
  onAtivo,
}: {
  l: Linha;
  aberto: boolean;
  onToggle: () => void;
  onEditar: (barras: string) => void;
  onNovo: () => void;
  onAtivo: () => void;
}) {
  const s = useAppState();
  const hist = s.fichas[l.codigo]?.historico ?? [];
  return (
    <>
      <tr className={`border-t ${l.inativo ? "opacity-50" : ""}`}>
        <td className="td font-mono text-xs">{l.codigo}</td>
        <td className="td">
          {l.nome}
          {l.semCadastro && (
            <span className="ml-2 rounded bg-warning-soft px-2 py-0.5 text-xs font-semibold">
              Sem cadastro
            </span>
          )}
        </td>
        <td className="td">
          {l.barras.length === 0 ? (
            <span className="text-xs text-muted-foreground">—</span>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {l.barras.map((b) => (
                <span
                  key={b.codigo}
                  className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-xs"
                  title={`1 ${b.unid}${b.fator ? ` = ${b.fator} UN` : ""}`}
                >
                  {b.codigo} · {b.unid}
                  <button
                    className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                    title="Editar este código"
                    onClick={() => onEditar(b.codigo)}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </td>
        <td className="td text-xs">
          <span
            className={`rounded px-2 py-0.5 font-semibold ${l.inativo ? "bg-muted" : "bg-ok-soft"}`}
          >
            {l.inativo ? "Inativo" : "Ativo"}
          </span>
        </td>
        <td className="td">
          <div className="flex flex-wrap gap-1">
            <button className="btn-secondary py-0.5 text-xs" onClick={onNovo}>
              + código
            </button>
            <button className="btn-secondary py-0.5 text-xs" onClick={onAtivo}>
              {l.inativo ? "Reativar" : "Inativar"}
            </button>
            {hist.length > 0 && (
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
              {hist.map((h, k) => (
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

function FormCodigo({
  inicial,
  onDone,
}: {
  inicial: { codigo: string; barrasAntigo: string | null };
  onDone: () => void;
}) {
  const s = useAppState();
  const ehEdicao = inicial.barrasAntigo !== null;
  const produto = inicial.codigo ? s.produtos[inicial.codigo] : undefined;
  const ficha = inicial.codigo ? s.fichas[inicial.codigo] : undefined;
  const antigo = ehEdicao
    ? ficha?.codigos.find((c) => c.codigo === inicial.barrasAntigo)
    : undefined;
  const [codigo, setCodigo] = useState(inicial.codigo);
  const [nome, setNome] = useState(produto?.nome ?? "");
  const [unidade, setUnidade] = useState(produto?.unidade ?? "UN");
  const [barras, setBarras] = useState(inicial.barrasAntigo ?? "");
  const [unid, setUnid] = useState(antigo?.unid ?? "");
  const [fator, setFator] = useState(antigo?.fator != null ? String(antigo.fator) : "");
  const [erro, setErro] = useState("");

  const conhecido = !!s.produtos[codigo.trim()];
  const salvar = (continuar: boolean) => {
    try {
      const cod = codigo.trim().replace(/\.0+$/, "");
      if (!cod) throw new Error("Informe o código do produto.");
      const barrasLimpo = normalizarGtin(barras);
      if (!codigoAceito(barrasLimpo))
        throw new Error("Código de barras inválido: use só números (6 a 14 dígitos).");
      // Produto fora do cadastro: cadastro mínimo (nome + unidade) só para o
      // código funcionar na bipagem. O saldo vem na próxima importação do Chronos.
      // Na edição, não cadastra nada: só corrige o código da ficha.
      if (!ehEdicao && !s.produtos[cod]) {
        if (!nome.trim()) throw new Error("Produto fora do cadastro: informe o nome.");
        const un = unidade.trim().toUpperCase() || "UN";
        if (ehKg(un)) throw new Error("Produtos em KG não entram no app.");
        setState((st) => ({
          ...st,
          produtos: {
            ...st.produtos,
            [cod]: {
              codigo: cod,
              nome: nome.trim(),
              unidade: un,
              categoria: "",
              saldo: 0,
              minimo: null,
              consumo: null,
            },
          },
        }));
      }
      const unidFinal = normalizarUnid(unid) || deduzirUnid(barrasLimpo) || "UN";
      const fatorNum = fator.trim() === "" ? null : Number(fator.replace(",", "."));
      if (fatorNum !== null && (!Number.isFinite(fatorNum) || fatorNum <= 0))
        throw new Error("Quantas UN contém precisa ser um número maior que zero.");
      const fatorFinal =
        fatorNum ?? fatorPadrao(unidFinal) ?? (unidFinal === "UN" ? 1 : null);
      const f = fichaDe(cod);
      const resto = ehEdicao
        ? f.codigos.filter((c) => c.codigo !== inicial.barrasAntigo)
        : f.codigos;
      if (resto.some((c) => c.codigo === barrasLimpo))
        throw new Error(`O código ${barrasLimpo} já está neste produto.`);
      salvarFicha(
        cod,
        {
          codigos: [...resto, { codigo: barrasLimpo, unid: unidFinal, fator: fatorFinal }],
          conversoes: f.conversoes,
          endereco: f.endereco,
          maximo: f.maximo,
          observacao: f.observacao,
        },
        ehEdicao ? "Editado na aba Códigos de barras" : "Adicionado na aba Códigos de barras",
      );
      setErro("");
      if (continuar && !ehEdicao) {
        setCodigo("");
        setNome("");
        setUnidade("UN");
        setBarras("");
        setUnid("");
        setFator("");
      } else onDone();
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  return (
    <section className="card mb-6 grid gap-3 p-5 md:grid-cols-4">
      <h2 className="font-semibold md:col-span-4">
        {ehEdicao ? "✏️ Editar código de barras" : "➕ Novo código de barras"}
      </h2>
      <label className="text-sm">
        <span className="text-muted-foreground">
          Produto (código) <span className="text-critical">*</span>
        </span>
        {ehEdicao ? (
          <div className="input mt-1 w-full bg-muted font-mono">
            {codigo}
            {produto ? ` · ${produto.nome}` : ""}
          </div>
        ) : (
          <CampoProduto
            className="input mt-1 w-full font-mono"
            value={codigo}
            onChange={(v) => setCodigo(v)}
            onEscolher={(c) => setCodigo(c)}
            placeholder="Bipe ou digite o código"
            autoFocus
          />
        )}
      </label>
      {!ehEdicao && !conhecido && (
        <>
          <label className="text-sm">
            <span className="text-muted-foreground">
              Nome do produto <span className="text-critical">*</span>
            </span>
            <input
              className="input mt-1 w-full"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Produto fora do cadastro"
            />
          </label>
          <label className="text-sm">
            <span className="text-muted-foreground">Unidade</span>
            <input
              className="input mt-1 w-full font-mono uppercase"
              value={unidade}
              onChange={(e) => setUnidade(e.target.value)}
              placeholder="UN"
            />
          </label>
        </>
      )}
      <label className="text-sm">
        <span className="text-muted-foreground">
          Código de barras <span className="text-critical">*</span>
        </span>
        <input
          className="input mt-1 w-full font-mono"
          value={barras}
          onChange={(e) => setBarras(e.target.value)}
          placeholder="Só números"
          autoFocus={ehEdicao}
        />
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Unidade da embalagem</span>
        <input
          className="input mt-1 w-full font-mono uppercase"
          value={unid}
          onChange={(e) => setUnid(e.target.value)}
          placeholder="UN, P15, FD-E…"
        />
        <span className="text-xs text-muted-foreground">
          Vazio = o app deduz: 14 dígitos com 9 = FD-E, 13 dígitos = UN.
        </span>
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Quantas UN contém</span>
        <input
          className="input mt-1 w-full font-mono"
          value={fator}
          onChange={(e) => setFator(e.target.value)}
          placeholder="Ex.: 450"
        />
        <span className="text-xs text-muted-foreground">
          Vazio = o app deduz (UN = 1, P15 = 15…).
        </span>
      </label>
      {erro && <p className="text-sm text-critical md:col-span-4">{erro}</p>}
      <div className="flex flex-wrap gap-2 md:col-span-4">
        <button className="btn-primary" onClick={() => salvar(false)}>
          Salvar
        </button>
        {!ehEdicao && (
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

/** Importa a planilha "Tabela de Produtos Cód. Barras" do Cronos. */
function ImportarTabela() {
  const s = useAppState();
  const input = useRef<HTMLInputElement>(null);
  const ler = async (file: File) => {
    let p: PreviaTabelaBarras;
    try {
      const { linhas, ignoradas } = await lerPlanilhaTabelaBarras(file);
      p = previaTabelaBarras(file.name, linhas, ignoradas, s.produtos, s.fichas, s.inativos);
    } catch (e) {
      alert((e as Error).message);
      return;
    }
    const temMudanca = p.novos + p.atualizados + p.inativos + p.reativados > 0;
    const texto =
      `${file.name}\n\n${p.novos} códigos novos · ${p.atualizados} produtos atualizados · ${p.jaEstavam} já estavam registrados` +
      `\n${p.inativos} inativos (o código fica registrado, mas não entram em novos lançamentos) · ${p.reativados} reativados` +
      `\n${p.semCadastro.length} produtos fora do cadastro (o código é salvo mesmo assim)` +
      `\n${p.recusados.length} recusados · ${p.ignoradas} linhas em branco ignoradas` +
      (p.recusados.length ? `\n\n${p.recusados.slice(0, 10).join("\n")}` : "") +
      `\n\nA coluna Estoque NÃO é importada. Nada será apagado. Confirmar?`;
    if (!temMudanca) return alert(`${texto.split("\n\nA coluna")[0]}\n\nNada para gravar.`);
    if (confirm(texto)) {
      aplicarTabelaBarras(p);
      alert(
        `Pronto: ${p.novos} códigos novos, ${p.atualizados} produtos atualizados, ${p.inativos} inativos marcados.`,
      );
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
        <FileUp className="h-4 w-4" /> Importar planilha
      </button>
    </>
  );
}
