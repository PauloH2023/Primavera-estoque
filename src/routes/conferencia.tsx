/**
 * ============================================================================
 * Tela: Conferência Físico × Sistema
 * ----------------------------------------------------------------------------
 * Uso na bancada:
 *   1. Bipe o código (leitor USB funciona como teclado) ou digite e tecle Enter.
 *   2. Informe a quantidade contada e tecle Enter.
 *      - Produto em UND, PCT ou FARDO: conte por embalagem (FARDO + PCT + UND);
 *        o app converte para a unidade do sistema (conversões na ficha do
 *        produto, em Produtos e mínimos).
 *      - "Modo bipagem": cada bipe soma 1 da embalagem lida (o GTIN do fardo
 *        soma 1 FARDO, o do pacote soma 1 PCT...).
 *   3. Ao terminar, clique em "Finalizar conferência".
 *      Cada diferença vira um AJUSTE PENDENTE (tela Ajustes), que precisa de
 *      motivo e aprovação antes de ser lançado no Chronos.
 * ============================================================================
 */
import { Check, Wrench } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell, EmptyData, LevelBadge } from "@/components/AppShell";
import { FormularioProdutoManual } from "@/components/FormularioProdutoManual";
import {
  abrirConferencia,
  acharProduto,
  finalizarConferencia,
  lerCodigo,
  registrarContagem,
  registrarContagemEmbalagens,
  removerContagem,
} from "@/lib/operacao";
import {
  converterContagem,
  embalagensDoProduto,
  fichaDe,
  normalizarUnid,
  separarMultiplicador,
} from "@/lib/fichas";
import { analyze, fmt, fmtDate, useAppState, type Product } from "@/lib/store";

/** "2 FD-E · 1 P60 · 3 UN" */
const textoEmbalagens = (c: Record<string, number>) =>
  Object.entries(c)
    .filter(([, q]) => q)
    .map(([u, q]) => `${fmt(q, 2)} ${u}`)
    .join(" · ");

/** Embalagens para contar o produto (só quando ele tem mais de uma). */
const embalagensDe = (p: Product) => {
  const l = embalagensDoProduto(p.unidade, fichaDe(p.codigo));
  return l.length > 1 ? l : [];
};

export const Route = createFileRoute("/conferencia")({
  // ?codigo=123 abre a tela já com o produto (vem da busca Ctrl+K)
  validateSearch: (s: Record<string, unknown>): { codigo?: string } => {
    const c = s["codigo"];
    return typeof c === "string" || typeof c === "number" ? { codigo: String(c) } : {};
  },
  head: () => ({
    meta: [
      { title: "Conferência Físico × Sistema — Primavera Estoque" },
      { name: "description", content: "Contagem física na bancada comparada ao saldo do Chronos." },
    ],
  }),
  component: Conferencia,
});

function Conferencia() {
  const s = useAppState();
  const { codigo } = Route.useSearch();
  const aberta = s.conferencias.find((c) => c.status === "aberta") ?? null;
  const historico = s.conferencias.filter((c) => c.status === "finalizada").slice(0, 10);

  const [termo, setTermo] = useState("");
  const [produto, setProduto] = useState<Product | null>(null);
  const [qtd, setQtd] = useState("");
  const [embs, setEmbs] = useState<Record<string, string>>({});
  const refEmb = useRef<Record<string, HTMLInputElement | null>>({});
  const [bipagem, setBipagem] = useState(false);
  const [erro, setErro] = useState("");
  const [obs, setObs] = useState("");
  const [aviso, setAviso] = useState("");
  // Produto que não existe: abre o cadastro manual em vez de só avisar.
  const [cadastro, setCadastro] = useState<string | null>(null);
  const refCodigo = useRef<HTMLInputElement>(null);
  const refQtd = useRef<HTMLInputElement>(null);

  // Se veio da busca rápida, já seleciona o produto
  useEffect(() => {
    if (codigo) {
      const p = acharProduto(codigo);
      if (p) {
        setProduto(p);
        setTimeout(() => refQtd.current?.focus(), 50);
      }
    }
  }, [codigo]);

  const itens = aberta?.itens ?? [];
  const resumo = useMemo(
    () => ({
      total: itens.length,
      ok: itens.filter((i) => i.fisico === i.sistema).length,
      falta: itens.filter((i) => i.fisico < i.sistema).length,
      sobra: itens.filter((i) => i.fisico > i.sistema).length,
    }),
    [itens],
  );

  if (!Object.keys(s.produtos).length)
    return (
      <AppShell title="🔍 Conferência Físico × Sistema">
        <EmptyData />
      </AppShell>
    );

  // Passo 1: localizar o produto pelo código ou GTIN de qualquer embalagem
  // (termoArg permite buscar de novo logo depois de cadastrar o produto)
  const buscar = (termoArg?: string) => {
    const t = termoArg ?? termo;
    setErro("");
    setAviso("");
    // "150*código" = 150 da embalagem bipada
    const mult = separarMultiplicador(t);
    if (!mult) {
      setErro("Multiplicador inválido. Use, por exemplo, 150* e bipe o código.");
      return;
    }
    const lido = lerCodigo(mult.codigo);
    if (!lido) {
      setErro(`Código "${mult.codigo}" não encontrado no estoque importado. Cadastre o produto abaixo para continuar.`);
      setCadastro(mult.codigo);
      return;
    }
    const q = mult.qtd;
    const p = lido.produto;
    const lista = embalagensDe(p);
    const emb = normalizarUnid(lido.embalagem ?? p.unidade);
    if (bipagem) {
      // Modo bipagem: soma 1 (ou o multiplicador) da embalagem lida e continua bipando
      try {
        if (lista.length || emb !== normalizarUnid(p.unidade)) {
          const total = registrarContagemEmbalagens(abrirConferencia(), p, { [emb]: q }, true);
          setAviso(`+${fmt(q, 2)} ${emb} · ${p.nome} (total ${fmt(total, 2)} ${p.unidade})`);
        } else {
          registrarContagem(abrirConferencia(), p, q, true);
          setAviso(`+${fmt(q, 2)} ${p.unidade} · ${p.nome}`);
        }
      } catch (e) {
        setErro(`${p.nome}: ${(e as Error).message} Preencha em Produtos e mínimos.`);
      }
      setTermo("");
      return;
    }
    setProduto(p);
    setTermo("");
    // Foca o campo da embalagem bipada (ou da unidade do sistema)
    const foco = lista.some((x) => x.unid === emb) ? emb : null;
    // Com multiplicador, já preenche a quantidade (ex.: 150* + bipe do fardo = 150 em FARDO)
    const pre = t.includes("*") || /\d\s*[xX×]/.test(t) ? String(q).replace(".", ",") : "";
    setEmbs(foco && pre ? { [foco]: pre } : {});
    setQtd(!foco && pre ? pre : "");
    setTimeout(() => (foco ? refEmb.current[foco] : refQtd.current)?.focus(), 30);
  };

  // Contagem por embalagem quando o produto tem mais de uma embalagem cadastrada
  const listaEmb = produto ? embalagensDe(produto) : [];
  const porEmb = listaEmb.length > 0;
  const lerEmbs = () => {
    const out: Record<string, number> = {};
    for (const e of listaEmb) {
      const t = (embs[e.unid] ?? "").trim();
      if (t) out[e.unid] = Number(t.replace(",", "."));
    }
    return out;
  };
  const previaEmb =
    produto && porEmb
      ? converterContagem(lerEmbs(), produto.unidade, fichaDe(produto.codigo))
      : null;

  // Passo 2: gravar a quantidade contada
  const registrar = () => {
    if (!produto) return;
    if (porEmb) {
      const c = lerEmbs();
      if (!Object.keys(c).length) {
        setErro("Informe a contagem em pelo menos uma embalagem (0 se não tem nada).");
        return;
      }
      if (Object.values(c).some((x) => !Number.isFinite(x) || x < 0)) {
        setErro("As quantidades precisam ser números (0 ou mais).");
        return;
      }
      try {
        const total = registrarContagemEmbalagens(abrirConferencia(), produto, c);
        setAviso(
          `✅ ${produto.nome}: ${textoEmbalagens(c) || "0"} = ${fmt(total, 2)} ${produto.unidade}`,
        );
      } catch (e) {
        setErro(`${(e as Error).message} Preencha em Produtos e mínimos.`);
        return;
      }
    } else {
      const n = Number(qtd.replace(",", "."));
      if (qtd.trim() === "" || !Number.isFinite(n) || n < 0) {
        setErro("Informe uma quantidade válida (0 ou mais).");
        return;
      }
      registrarContagem(abrirConferencia(), produto, n);
      setAviso(`✅ ${produto.nome}: ${fmt(n, 2)} ${produto.unidade} registrado`);
    }
    setProduto(null);
    setQtd("");
    setEmbs({});
    setErro("");
    setTimeout(() => refCodigo.current?.focus(), 30);
  };

  const finalizar = () => {
    if (!aberta) return;
    const difs = resumo.falta + resumo.sobra;
    if (
      !confirm(
        `Finalizar conferência com ${resumo.total} itens? ${difs} diferença(s) vão virar ajustes pendentes.`,
      )
    )
      return;
    const n = finalizarConferencia(aberta.id, obs);
    setObs("");
    setAviso(`Conferência finalizada. ${n} ajuste(s) criado(s) na tela Ajustes.`);
  };

  const pa = produto ? analyze(produto, s.rules) : null;

  return (
    <AppShell
      title="🔍 Conferência Físico × Sistema"
      actions={
        <Link to="/ajustes" className="btn-secondary">
          <Wrench className="h-4 w-4" /> Ver ajustes
        </Link>
      }
    >
      <div className="grid gap-6 xl:grid-cols-5">
        {/* ---------- Coluna esquerda: leitura ---------- */}
        <section className="card p-5 xl:col-span-2">
          <div className="eyebrow">Bancada</div>
          <h2 className="mt-1 text-lg font-bold">Bipe ou digite o código</h2>
          <div className="mt-3 flex gap-2">
            <input
              ref={refCodigo}
              autoFocus
              className="input flex-1 font-mono text-lg"
              placeholder="Código ou GTIN (ex.: 150* + bipe)"
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && buscar()}
            />
            <button className="btn-primary" onClick={() => buscar()}>
              OK
            </button>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={bipagem}
              onChange={(e) => setBipagem(e.target.checked)}
            />
            Modo bipagem (cada leitura soma 1 da embalagem lida; 150* antes do bipe soma 150)
          </label>

          {erro && (
            <p
              key={erro}
              className="mv-tremer mt-3 rounded bg-critical-soft p-2 text-sm text-critical"
            >
              {erro}
            </p>
          )}
          {aviso && (
            <p key={aviso} className="mv-toast mt-3 rounded bg-ok-soft p-2 text-sm text-ok">
              {aviso}
            </p>
          )}
          {cadastro !== null && (
            <FormularioProdutoManual
              termo={cadastro}
              onSalvar={(p) => {
                setCadastro(null);
                buscar(p.codigo);
              }}
              onCancelar={() => setCadastro(null)}
            />
          )}

          {produto && pa && (
            <div className="mt-4 rounded-xl border-2 border-primary/30 bg-secondary p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-xs text-muted-foreground">{produto.codigo}</div>
                  <div className="font-semibold">{produto.nome}</div>
                </div>
                <LevelBadge level={pa.level} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-xs text-muted-foreground">Saldo no sistema</div>
                  <div className="font-mono text-xl font-bold">
                    {fmt(produto.saldo, 2)} <span className="text-xs">{produto.unidade}</span>
                  </div>
                </div>
                {!porEmb && (
                  <div>
                    <div className="text-xs text-muted-foreground">Quantidade contada</div>
                    <input
                      ref={refQtd}
                      className="input w-full font-mono text-xl"
                      inputMode="decimal"
                      value={qtd}
                      onChange={(e) => setQtd(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && registrar()}
                    />
                  </div>
                )}
              </div>
              {porEmb && (
                <div className="mt-3">
                  <div className="text-xs text-muted-foreground">Contagem por embalagem</div>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    {listaEmb.map(({ unid: k, fator }) => (
                      <label key={k} className="text-xs">
                        <span className="font-semibold">{k}</span>
                        <span className="ml-1 text-[10px] text-muted-foreground">
                          {fator ? `${fmt(fator)} UN` : "? UN"}
                        </span>
                        <input
                          ref={(el) => {
                            refEmb.current[k] = el;
                          }}
                          className="input mt-1 w-full font-mono text-lg"
                          inputMode="decimal"
                          value={embs[k] ?? ""}
                          onChange={(e) => setEmbs((x) => ({ ...x, [k]: e.target.value }))}
                          onKeyDown={(e) => e.key === "Enter" && registrar()}
                        />
                      </label>
                    ))}
                  </div>
                  {previaEmb && (
                    <p className={`mt-2 text-sm ${previaEmb.erro ? "text-critical" : ""}`}>
                      {previaEmb.erro ? (
                        <>
                          ⚠️ {previaEmb.erro}{" "}
                          <Link to="/cadastro" className="underline">
                            Preencher em Produtos e mínimos
                          </Link>
                        </>
                      ) : (
                        <>
                          Total:{" "}
                          <b className="font-mono">
                            {fmt(previaEmb.total, 2)} {produto.unidade}
                          </b>
                        </>
                      )}
                    </p>
                  )}
                </div>
              )}
              <div className="mt-3 flex gap-2">
                <button className="btn-primary" onClick={registrar}>
                  Registrar contagem
                </button>
                <button className="btn-secondary" onClick={() => setProduto(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ---------- Coluna direita: itens contados ---------- */}
        <section className="card xl:col-span-3">
          <div className="card-head">
            <div>
              <h2 className="font-bold">Conferência em andamento</h2>
              <p className="text-xs text-muted-foreground">
                {aberta
                  ? `Aberta em ${fmtDate(aberta.inicio)} por ${aberta.usuario}`
                  : "Nenhuma conferência aberta. Ela começa no primeiro item registrado."}
              </p>
            </div>
            <div className="flex gap-2 text-xs">
              <span className="pill bg-ok-soft text-ok">✅ {resumo.ok} ok</span>
              <span className="pill bg-critical-soft text-critical">⬇ {resumo.falta} falta</span>
              <span className="pill bg-warning-soft text-warning">⬆ {resumo.sobra} sobra</span>
            </div>
          </div>
          <div className="max-h-[480px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted">
                <tr>
                  <th className="th">Código</th>
                  <th className="th">Produto</th>
                  <th className="th text-right">Sistema</th>
                  <th className="th text-right">Físico</th>
                  <th className="th text-right">Diferença</th>
                  <th className="th" />
                </tr>
              </thead>
              <tbody>
                {itens.length === 0 && (
                  <tr>
                    <td colSpan={6} className="td py-8 text-center text-muted-foreground">
                      Nenhum item contado ainda.
                    </td>
                  </tr>
                )}
                {itens.map((i) => {
                  const d = i.fisico - i.sistema;
                  return (
                    <tr key={i.codigo} className="border-t">
                      <td className="td font-mono text-xs">{i.codigo}</td>
                      <td className="td">{i.nome}</td>
                      <td className="td text-right font-mono">{fmt(i.sistema, 2)}</td>
                      <td className="td text-right font-mono font-semibold">
                        {fmt(i.fisico, 2)}
                        {i.porEmbalagem && (
                          <div className="text-[10px] font-normal text-muted-foreground">
                            {textoEmbalagens(i.porEmbalagem)}
                          </div>
                        )}
                      </td>
                      <td
                        className={`td text-right font-mono font-bold ${d < 0 ? "text-critical" : d > 0 ? "text-warning" : "text-ok"}`}
                      >
                        {d > 0 ? "+" : ""}
                        {fmt(d, 2)}
                      </td>
                      <td className="td text-right">
                        <button
                          className="text-xs text-muted-foreground hover:text-critical"
                          onClick={() => aberta && removerContagem(aberta.id, i.codigo)}
                        >
                          remover
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {aberta && itens.length > 0 && (
            <div className="flex flex-wrap items-end gap-3 border-t p-4">
              <label className="flex-1 text-sm">
                <span className="text-muted-foreground">Observação (opcional)</span>
                <input
                  className="input mt-1 w-full"
                  value={obs}
                  onChange={(e) => setObs(e.target.value)}
                  placeholder="Ex.: conferência do corredor 3"
                />
              </label>
              <button className="btn-primary" onClick={finalizar}>
                <Check className="h-4 w-4" /> Finalizar conferência
              </button>
            </div>
          )}
        </section>
      </div>

      {/* ---------- Histórico ---------- */}
      {historico.length > 0 && (
        <section className="card mt-6">
          <div className="card-head">
            <h2 className="font-bold">Últimas conferências</h2>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="th">Início</th>
                <th className="th">Fim</th>
                <th className="th">Usuário</th>
                <th className="th text-right">Itens</th>
                <th className="th text-right">Diferenças</th>
                <th className="th">Observação</th>
              </tr>
            </thead>
            <tbody>
              {historico.map((c) => (
                <tr key={c.id} className="border-t">
                  <td className="td font-mono text-xs">{fmtDate(c.inicio)}</td>
                  <td className="td font-mono text-xs">{fmtDate(c.fim)}</td>
                  <td className="td">{c.usuario}</td>
                  <td className="td text-right font-mono">{c.itens.length}</td>
                  <td className="td text-right font-mono">
                    {c.itens.filter((i) => i.fisico !== i.sistema).length}
                  </td>
                  <td className="td text-xs text-muted-foreground">{c.observacao || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </AppShell>
  );
}
