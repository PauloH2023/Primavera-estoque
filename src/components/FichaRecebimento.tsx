/**
 * Ficha de contagem de mercadorias recebidas (Produção → Estoque) — tela.
 * Mesma ordem da ficha de papel: data/turno, produtos, quantidades em
 * FD / PCT / CX / UN e o total em unidades calculado pelo app.
 */
import { Check, FileText, Plus, ScanBarcode, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { FormularioProdutoManual } from "@/components/FormularioProdutoManual";
import { ListaBusca } from "@/components/ListaBusca";
import { separarMultiplicador } from "@/lib/fichas";
import { lerCodigo } from "@/lib/operacao";
import {
  EMBALAGENS_RECEBIDAS,
  abrirFicha,
  baixarPdfRecebimento,
  colunaDaEmbalagem,
  definirPallets,
  palletsFicha,
  unidadesFicha,
  dataBr,
  definirFator,
  definirQtd,
  descartarFichaVazia,
  editarCabecalho,
  finalizarFicha,
  marcarLancada,
  nomeEmbalagem,
  pendenciasFicha,
  removerItem,
  somarItem,
  textoQtd,
  totalItem,
} from "@/lib/recebimento";
import {
  useAppState,
  type EmbalagemRecebida,
  type FichaRecebimento,
  type Product,
} from "@/lib/store";

const un = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR"));

export function FichaRecebimentoPainel() {
  const s = useAppState();
  const aberta = s.recebimentos.find((f) => f.status === "aberta");
  return (
    <section className="card mb-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="eyebrow">Ficha de contagem de mercadorias recebidas</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Igual à ficha de papel: escolha o produto (ou bipe) e informe fardos, pacotes, caixas e
            unidades — o app soma tudo em unidades.
          </p>
        </div>
        {!aberta && (
          <button className="btn-primary" onClick={() => abrirFicha()}>
            <Plus className="h-4 w-4" /> Nova ficha de recebimento
          </button>
        )}
      </div>
      {aberta && <FichaAberta f={aberta} produtos={Object.values(s.produtos)} />}
      <QuadroFichas aberta={aberta ?? null} />
    </section>
  );
}

/** Quadro das fichas: Em contagem → Falta lançar no Cronos → Lançado no Cronos. */
function QuadroFichas({ aberta }: { aberta: FichaRecebimento | null }) {
  const s = useAppState();
  const [todos, setTodos] = useState(false);
  const semana = Date.now() - 7 * 864e5;
  const lancadas = s.recebimentos.filter(
    (f) =>
      f.status === "lancada" &&
      (todos || new Date(f.historico.at(-1)?.data ?? f.criadoEm).getTime() >= semana),
  );
  const colunas: { titulo: string; cor: string; fichas: FichaRecebimento[] }[] = [
    { titulo: "Em contagem", cor: "border-t-monitor", fichas: aberta ? [aberta] : [] },
    {
      titulo: "Falta lançar no Cronos",
      cor: "border-t-warning",
      fichas: s.recebimentos.filter((f) => f.status === "finalizada"),
    },
    { titulo: "Lançado no Cronos", cor: "border-t-ok", fichas: lancadas },
  ];
  return (
    <div className="mt-6">
      <div className="mb-2 flex items-center justify-end">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
          Mostrar lançados antigos (padrão: últimos 7 dias)
        </label>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {colunas.map((c) => (
          <div key={c.titulo} className={`rounded-xl border border-t-4 bg-card ${c.cor}`}>
            <div className="flex items-center justify-between border-b px-3 py-2 text-sm font-semibold">
              {c.titulo}
              <span className="font-mono text-muted-foreground">{c.fichas.length}</span>
            </div>
            <div className="space-y-2 p-2">
              {c.fichas.length === 0 && (
                <p className="py-4 text-center text-xs text-muted-foreground">Vazio</p>
              )}
              {c.fichas.map((f) => (
                <div
                  key={f.id}
                  className="mv-entrar rounded-lg border bg-background/40 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <b className="font-mono">{f.numero}</b>
                    <span className="text-muted-foreground">
                      {dataBr(f.data)} · {f.turno}
                    </span>
                  </div>
                  <div className="mt-1 flex gap-3 font-mono text-sm">
                    <span>
                      <b>{palletsFicha(f)}</b> pallet(s)
                    </span>
                    <span>
                      <b>{un(unidadesFicha(f))}</b> UN
                    </span>
                  </div>
                  <ul className="mt-1 space-y-0.5 text-muted-foreground">
                    {f.itens.map((i) => (
                      <li key={i.id} className="truncate">
                        {i.pallets ? `${i.pallets} plt · ` : ""}
                        {i.nome} — {textoQtd(i.qtd) || "sem quantidade"}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <button
                      className="btn-secondary px-2 py-1 text-xs"
                      onClick={() => baixarPdfRecebimento(f)}
                    >
                      <FileText className="h-4 w-4" /> PDF
                    </button>
                    {f.status === "finalizada" && (
                      <button
                        className="btn-success px-2 py-1 text-xs"
                        onClick={() =>
                          confirm(
                            `Confirmar que a entrada da ficha ${f.numero} já foi lançada no Cronos?`,
                          ) && marcarLancada(f.id)
                        }
                      >
                        <Send className="h-4 w-4" /> Lançado no Cronos
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FichaAberta({ f, produtos }: { f: FichaRecebimento; produtos: Product[] }) {
  const [busca, setBusca] = useState("");
  const [escolhido, setEscolhido] = useState<Product | null>(null);
  const [qtd, setQtd] = useState<Record<EmbalagemRecebida, string>>({
    FD: "",
    PCT: "",
    CX: "",
    UN: "",
  });
  const [bipe, setBipe] = useState("");
  const [pallets, setPallets] = useState("");
  const [msg, setMsg] = useState("");
  // Produto que não existe: abre o cadastro manual em vez de só avisar.
  const [cadastro, setCadastro] = useState<string | null>(null);

  // (termoArg permite bipar de novo logo depois de cadastrar o produto)
  const lerBipe = (termoArg?: string) => {
    const t = (termoArg ?? bipe).trim();
    if (!t) return;
    const m = separarMultiplicador(t);
    const lido = lerCodigo(m ? m.codigo : t);
    if (!lido) {
      setMsg(`Código "${m ? m.codigo : t}" não encontrado. Cadastre o produto abaixo para incluir.`);
      setCadastro(m ? m.codigo : t);
      return;
    }
    const col = colunaDaEmbalagem(lido.embalagem);
    somarItem(f.id, lido.produto, { [col]: m ? m.qtd : 1 });
    setMsg(`+${m ? m.qtd : 1} ${col} · ${lido.produto.nome}`);
    setBipe("");
  };

  const incluir = () => {
    if (!escolhido) return setMsg("Escolha o produto na lista (ou bipe o código).");
    const n: Partial<Record<EmbalagemRecebida, number>> = {};
    for (const e of EMBALAGENS_RECEBIDAS) {
      const v = Number(qtd[e].replace(",", "."));
      if (qtd[e].trim() && (!Number.isFinite(v) || v < 0))
        return setMsg(`Quantidade de ${nomeEmbalagem[e].toLowerCase()} inválida.`);
      if (v) n[e] = v;
    }
    if (!Object.keys(n).length) return setMsg("Informe pelo menos uma quantidade.");
    const plt = Number(pallets) || 0;
    if (plt < 0 || !Number.isInteger(plt)) return setMsg("Pallets: use um número inteiro.");
    somarItem(f.id, escolhido, n, plt);
    setPallets("");
    setEscolhido(null);
    setBusca("");
    setQtd({ FD: "", PCT: "", CX: "", UN: "" });
    setMsg("");
  };

  const pend = pendenciasFicha(f);
  const total = f.itens.reduce((t, i) => t + (totalItem(i).total ?? 0), 0);

  return (
    <div className="mt-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <div className="font-mono font-bold">{f.numero}</div>
        <label>
          <span className="block text-xs text-muted-foreground">Data</span>
          <input
            type="date"
            className="input py-1"
            value={f.data}
            onChange={(e) => editarCabecalho(f.id, { data: e.target.value })}
          />
        </label>
        <label>
          <span className="block text-xs text-muted-foreground">Turno</span>
          <select
            className="input py-1"
            value={f.turno}
            onChange={(e) =>
              editarCabecalho(f.id, { turno: e.target.value as FichaRecebimento["turno"] })
            }
          >
            <option>Manhã</option>
            <option>Tarde</option>
            <option>Noite</option>
          </select>
        </label>
        <div className="text-xs text-muted-foreground">
          Responsável: <b className="text-foreground">{f.responsavel}</b> · Origem: Produção ·
          Destino: Estoque
        </div>
      </div>

      {/* Bipe rápido: cada leitura soma 1 da embalagem lida (150* + bipe soma 150) */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className="input w-72 pl-9 font-mono"
            placeholder="Bipe o código (ou 150* + bipe)"
            value={bipe}
            onChange={(e) => setBipe(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && lerBipe()}
          />
        </div>
        <span className="text-xs text-muted-foreground">
          O código do fardo soma em FD, o do pacote em PCT, o da unidade em UN.
        </span>
      </div>

      {/* Inclusão manual, como na ficha de papel */}
      <div className="mt-3 grid items-end gap-2 md:grid-cols-[minmax(220px,2fr)_repeat(5,minmax(64px,1fr))_auto]">
        <label className="text-xs text-muted-foreground">
          Produto
          <ListaBusca
            value={busca}
            onChange={(v) => {
              setBusca(v);
              setEscolhido(null);
            }}
            onEscolher={(o) => {
              setEscolhido(produtos.find((p) => p.codigo === o.detalhe) ?? null);
              setBusca(o.rotulo);
            }}
            placeholder="Digite o nome ou o código"
            opcoes={produtos.map((p) => ({ valor: p.nome, rotulo: p.nome, detalhe: p.codigo }))}
          />
        </label>
        <label className="text-xs text-muted-foreground">
          Pallets
          <input
            className="input w-full text-right font-mono"
            inputMode="numeric"
            value={pallets}
            onChange={(ev) => setPallets(ev.target.value)}
            onKeyDown={(ev) => ev.key === "Enter" && incluir()}
          />
        </label>
        {EMBALAGENS_RECEBIDAS.map((e) => (
          <label key={e} className="text-xs text-muted-foreground">
            {e === "UN" ? "UND" : e}
            <input
              className="input w-full text-right font-mono"
              inputMode="decimal"
              value={qtd[e]}
              onChange={(ev) => setQtd((q) => ({ ...q, [e]: ev.target.value }))}
              onKeyDown={(ev) => ev.key === "Enter" && incluir()}
            />
          </label>
        ))}
        <button className="btn-primary" onClick={incluir}>
          <Plus className="h-4 w-4" /> Incluir
        </button>
      </div>
      {msg && <p className="mt-2 text-sm text-muted-foreground">{msg}</p>}
      {cadastro !== null && (
        <FormularioProdutoManual
          termo={cadastro}
          onSalvar={(p) => {
            setCadastro(null);
            lerBipe(p.codigo);
          }}
          onCancelar={() => setCadastro(null)}
        />
      )}

      {f.itens.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="th">Hora</th>
                <th className="th">Produto</th>
                <th className="th text-right">Pallets</th>
                {EMBALAGENS_RECEBIDAS.map((e) => (
                  <th key={e} className="th text-right">
                    {e === "UN" ? "UND" : e}
                  </th>
                ))}
                <th className="th text-right">Total (UN)</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {f.itens.map((i) => {
                const t = totalItem(i);
                return (
                  <tr key={i.id} className="border-t align-top">
                    <td className="td font-mono text-xs">{i.hora}</td>
                    <td className="td">
                      <div className="font-medium">{i.nome}</div>
                      <div className="font-mono text-xs text-muted-foreground">{i.codigo}</div>
                      {t.faltam.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-2">
                          {t.faltam.map((e) => (
                            <Conversao key={e} codigo={i.codigo} nome={i.nome} e={e} />
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="td">
                      <input
                        className="input w-16 py-1 text-right font-mono"
                        inputMode="numeric"
                        value={i.pallets || ""}
                        onChange={(ev) => definirPallets(f.id, i.id, Number(ev.target.value))}
                      />
                    </td>
                    {EMBALAGENS_RECEBIDAS.map((e) => (
                      <td key={e} className="td">
                        <input
                          className="input w-20 py-1 text-right font-mono"
                          inputMode="decimal"
                          value={i.qtd[e] || ""}
                          onChange={(ev) =>
                            definirQtd(f.id, i.id, e, Number(ev.target.value.replace(",", ".")))
                          }
                        />
                      </td>
                    ))}
                    <td
                      className={`td text-right font-mono font-bold ${t.total == null ? "text-warning" : ""}`}
                    >
                      {t.total == null ? "falta conversão" : un(t.total)}
                    </td>
                    <td className="td">
                      <button
                        className="btn-ghost px-2 py-1"
                        title="Tirar da ficha"
                        onClick={() =>
                          confirm(`Tirar ${i.nome} desta ficha?`) && removerItem(f.id, i.id)
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t">
                <td className="td" colSpan={2}>
                  {f.itens.length} produto(s)
                </td>
                <td className="td text-right font-mono font-bold">{palletsFicha(f)}</td>
                <td className="td text-xs text-muted-foreground" colSpan={4}>
                  pallets · total em unidades →
                </td>
                <td className="td text-right font-mono font-bold">{un(total)}</td>
                <td className="td" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <label className="mt-3 block text-xs text-muted-foreground">
        Observação
        <input
          className="input mt-1 w-full"
          value={f.observacao}
          onChange={(e) => editarCabecalho(f.id, { observacao: e.target.value })}
        />
      </label>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          className="btn-primary"
          disabled={pend.length > 0}
          title={pend.join(" ")}
          onClick={() => {
            if (!confirm(`Finalizar a ficha ${f.numero} com ${f.itens.length} produto(s)?`)) return;
            const erro = finalizarFicha(f.id);
            if (erro) setMsg(erro);
          }}
        >
          <Check className="h-4 w-4" /> Finalizar ficha
        </button>
        <button className="btn-secondary" onClick={() => baixarPdfRecebimento(f)}>
          <FileText className="h-4 w-4" /> PDF (para imprimir)
        </button>
        {f.itens.length === 0 && (
          <button className="btn-ghost" onClick={() => descartarFichaVazia(f.id)}>
            Descartar ficha vazia
          </button>
        )}
        {pend.length > 0 && f.itens.length > 0 && (
          <span className="text-xs text-warning">{pend[0]}</span>
        )}
      </div>
    </div>
  );
}

/** Pergunta uma vez quantas UN tem a embalagem e guarda na tabela de conversão do produto. */
function Conversao({ codigo, nome, e }: { codigo: string; nome: string; e: EmbalagemRecebida }) {
  const [n, setN] = useState("");
  const [erro, setErro] = useState("");
  if (e === "UN") return null;
  const salvar = () => {
    const r = definirFator(codigo, e, Number(n.replace(",", ".")));
    setErro(r ?? "");
  };
  return (
    <div
      className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-warning/40 bg-warning-soft px-2 py-1 text-xs"
      title={`Quantas unidades tem 1 ${nomeEmbalagem[e].toLowerCase()} de ${nome}? Fica guardado para as próximas fichas.`}
    >
      <span>
        1 <b>{e}</b> =
      </span>
      <input
        className="input w-20 py-0.5 text-right font-mono"
        inputMode="numeric"
        value={n}
        onChange={(ev) => setN(ev.target.value)}
        onKeyDown={(ev) => ev.key === "Enter" && salvar()}
      />
      <span>UN</span>
      <button className="btn-secondary px-2 py-0.5 text-xs" onClick={salvar}>
        Guardar
      </button>
      {erro && <span className="text-critical">{erro}</span>}
    </div>
  );
}
