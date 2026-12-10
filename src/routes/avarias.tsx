/**
 * ============================================================================
 * Tela: Avarias
 * ----------------------------------------------------------------------------
 * Registro de mercadoria danificada em 5 etapas:
 *   1. Identificação  2. Produtos  3. Classificação  4. Fotos  5. Confirmação
 * Depois, a ocorrência é acompanhada pela linha do tempo (anotações,
 * mudança de situação, novos anexos). Nada é apagado: cancela com motivo.
 * Cliente, motorista, rota, origem e tipo vêm dos Cadastros auxiliares.
 * ============================================================================
 */
import { NotaDevolucao } from "@/components/NotaDevolucao";
import { CampoValorNf, lerValorReais } from "@/components/CampoValorNf";
import { GraficosOcorrencias } from "@/components/GraficosOcorrencias";
import { ListaBusca } from "@/components/ListaBusca";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileText,
  Plus,
  TriangleAlert,
} from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { baixarPdfLista, baixarPdfOcorrencia } from "@/lib/pdfPadrao";
import { AppShell } from "@/components/AppShell";
import { formatarCnpj } from "@/lib/nfe";
import { CampoProduto } from "@/components/CampoProduto";
import { FormularioProdutoManual } from "@/components/FormularioProdutoManual";
import {
  ABERTAS,
  agoraLocal,
  Campo,
  corStatus,
  EnviarAnexos,
  Galeria,
  Indicador,
  reais,
} from "@/components/OcorrenciaUI";
import { guardarAnexo, lerAnexo, tamanhoTexto } from "@/lib/anexos";
import { opcoes } from "@/lib/cadastros";
import { lerCodigo, lerComMultiplicador } from "@/lib/operacao";
import { baixarRelatorioAvarias } from "@/lib/relatorioAvarias";
import {
  acharLacre,
  acharPapel,
  normalizarPapel,
  anexar,
  anotar,
  conferirLacre,
  incluirLacre,
  lacreLabel,
  mudarStatus,
  normalizarLacre,
  novoLacre,
  registrarOcorrencia,
  statusLabel,
  validarOcorrencia,
  valorEstimado,
  valorItem,
  type DadosOcorrencia,
} from "@/lib/ocorrencias";
import {
  fmt,
  fmtDate,
  useAppState,
  type AnexoInfo,
  type ItemOcorrencia,
  type Ocorrencia,
  type StatusOcorrencia,
} from "@/lib/store";

export const Route = createFileRoute("/avarias")({
  head: () => ({
    meta: [
      { title: "Avarias — Primavera Estoque" },
      { name: "description", content: "Registro e acompanhamento de mercadorias avariadas." },
      { property: "og:title", content: "Avarias — Primavera Estoque" },
      { property: "og:description", content: "Registro e acompanhamento de mercadorias avariadas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Avarias,
});

function Avarias() {
  const s = useAppState();
  const [novo, setNovo] = useState<{ papel: string } | null>(null);
  const [bipe, setBipe] = useState("");
  const [relatorio, setRelatorio] = useState(false);
  const hojeIso = new Date().toISOString().slice(0, 10);
  const [de, setDe] = useState(`${hojeIso.slice(0, 8)}01`);
  const [ate, setAte] = useState(hojeIso);
  // Bipou o código do papel: abre a avaria dele ou começa uma nova já com o código.
  // (Se o número for de um lacre já registrado, também abre a avaria dele.)
  const lerPapel = () => {
    const n = normalizarPapel(bipe);
    if (!n) return;
    const dono = acharPapel(n) ?? acharLacre(normalizarLacre(n));
    if (dono) {
      setAberta(dono.id);
      setNovo(null);
    } else setNovo({ papel: n });
    setBipe("");
  };
  const [aberta, setAberta] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<"abertas" | "todas" | StatusOcorrencia>("abertas");
  const [origem, setOrigem] = useState("");
  const avarias = s.ocorrencias.filter((o) => o.tipo === "avaria");
  const lista = useMemo(
    () =>
      avarias.filter(
        (o) =>
          (filtro === "todas" ||
            (filtro === "abertas" ? ABERTAS.includes(o.status) : o.status === filtro)) &&
          (!origem || o.origem === origem) &&
          (!q ||
            `${o.numero} ${o.lacres.map((l) => l.numero).join(" ")} ${o.papel} ${o.pedido} ${o.vendedor} ${o.nf} ${o.clienteNome} ${o.clienteCodigo} ${o.motorista} ${o.rota} ${o.itens.map((i) => `${i.codigo} ${i.nome}`).join(" ")}`
              .toLowerCase()
              .includes(q.toLowerCase())),
      ),
    [avarias, filtro, origem, q],
  );
  const abertas = avarias.filter((o) => ABERTAS.includes(o.status));
  const sel = aberta ? s.ocorrencias.find((o) => o.id === aberta) : undefined;

  const exportar = (pdf = false) => {
    const linhas = lista.flatMap((o) =>
      o.itens.map((i) => ({
        Número: o.numero,
        Data: fmtDate(o.data),
        Lacres: o.lacres.map((l) => `${l.numero} (${lacreLabel[l.situacao]})`).join(", "),
        "Papel de avaria": o.papel,
        Pedido: o.pedido,
        Vendedor: o.vendedor,
        NF: o.nf,
        "Emissão da NF": o.emissaoNf ? o.emissaoNf.split("-").reverse().join("/") : "",
        "Cód. cliente": o.clienteCodigo,
        Cliente: o.clienteNome,
        Motorista: o.motorista,
        Rota: o.rota,
        Origem: o.origem,
        Tipo: o.classificacao,
        Código: i.codigo,
        Produto: i.nome,
        Quantidade: i.quantidade,
        Unidade: i.unidade,
        "Total/parcial": i.total ? "Total" : "Parcial",
        "Valor unitário": i.valorUnit ?? "",
        "Valor estimado": valorItem(i) ?? "",
        Situação: statusLabel[o.status],
        "Registrado por": o.criadoPor,
      })),
    );
    if (pdf)
      return baixarPdfLista(
        "Avarias",
        linhas,
        "avarias",
        `Situação: ${filtro === "abertas" ? "em aberto" : filtro === "todas" ? "todas" : statusLabel[filtro]}${origem ? ` · Origem: ${origem}` : ""}${q ? ` · Busca: ${q}` : ""}`,
      );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "Avarias");
    XLSX.writeFile(wb, `avarias-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <AppShell
      title="💥 Avarias"
      actions={
        <>
          <input
            className="input w-64 font-mono"
            placeholder="📷 Bipar código do papel"
            value={bipe}
            onChange={(e) => setBipe(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && lerPapel()}
            title="Papel já registrado abre a avaria; papel novo começa uma avaria"
          />
          <button className="btn-secondary" onClick={() => setRelatorio((v) => !v)}>
            <FileText className="h-4 w-4" /> Relatório
          </button>
          {lista.length > 0 && (
            <>
              <button className="btn-secondary" onClick={() => exportar()}>
                <Download className="h-4 w-4" /> Exportar
              </button>
              <button className="btn-secondary" onClick={() => exportar(true)}>
                <Download className="h-4 w-4" /> PDF
              </button>
            </>
          )}
          <button className="btn-primary" onClick={() => setNovo(novo ? null : { papel: "" })}>
            <Plus className="h-4 w-4" /> Registrar avaria
          </button>
        </>
      }
    >
      {relatorio && (
        <section className="card mb-4 flex flex-wrap items-end gap-3 p-4 text-sm">
          <b className="w-full">📄 Relatório de avarias (PDF)</b>
          <label>
            <span className="text-muted-foreground">De</span>
            <input
              type="date"
              className="input mt-1 block"
              value={de}
              onChange={(e) => setDe(e.target.value)}
            />
          </label>
          <label>
            <span className="text-muted-foreground">Até</span>
            <input
              type="date"
              className="input mt-1 block"
              value={ate}
              onChange={(e) => setAte(e.target.value)}
            />
          </label>
          <button
            className="btn-primary"
            disabled={!de || !ate || de > ate}
            onClick={() => baixarRelatorioAvarias(s, de, ate)}
          >
            <Download className="h-4 w-4" /> Baixar PDF
          </button>
          <span className="text-xs text-muted-foreground">
            Resumo, lacres, totais por origem e motorista e a lista detalhada do período.
          </span>
        </section>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Indicador
          titulo="Avarias em aberto"
          valor={String(abertas.length)}
          onClick={() => setFiltro("abertas")}
        />
        <Indicador
          titulo="Novas (sem tratamento)"
          valor={String(avarias.filter((o) => o.status === "nova").length)}
          onClick={() => setFiltro("nova")}
        />
        <Indicador
          titulo="Lacres pendentes"
          valor={String(
            avarias
              .flatMap((o) => (o.status === "cancelada" ? [] : o.lacres))
              .filter((l) => l.situacao === "pendente").length,
          )}
          onClick={() => setFiltro("abertas")}
        />
        <Indicador
          titulo="Valor estimado em aberto"
          valor={reais(abertas.reduce((t, o) => t + valorEstimado(o), 0))}
        />
      </div>

      <GraficosOcorrencias ocorrencias={avarias} tipo="avaria" />

      {novo && (
        <NovaAvaria
          key={novo.papel || "novo"}
          papelInicial={novo.papel}
          onDone={(id) => {
            setNovo(null);
            if (id) setAberta(id);
          }}
        />
      )}

      <section className="card">
        <div className="card-head flex-wrap">
          <h2 className="font-bold">Ocorrências · {lista.length}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input
              className="input w-72 py-1"
              placeholder="🔎 Nº, papel, NF, cliente…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              className="input py-1"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value as typeof filtro)}
            >
              <option value="abertas">Em aberto</option>
              <option value="todas">Todas</option>
              {(Object.keys(statusLabel) as StatusOcorrencia[]).map((k) => (
                <option key={k} value={k}>
                  {statusLabel[k]}
                </option>
              ))}
            </select>
            <select
              className="input py-1"
              value={origem}
              onChange={(e) => setOrigem(e.target.value)}
            >
              <option value="">Todas as origens</option>
              {opcoes("origensAvaria").map((x) => (
                <option key={x.id}>{x.nome}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="th">Nº / data</th>
                <th className="th">Papel / cliente</th>
                <th className="th">Motorista / rota</th>
                <th className="th">Produtos</th>
                <th className="th">Origem / tipo</th>
                <th className="th text-right">Valor estimado</th>
                <th className="th">Situação</th>
              </tr>
            </thead>
            <tbody>
              {lista.length === 0 && (
                <tr>
                  <td colSpan={7} className="td py-10 text-center text-muted-foreground">
                    Nenhuma avaria neste filtro. Use <b>➕ Registrar avaria</b>.
                  </td>
                </tr>
              )}
              {lista.map((o) => (
                <tr
                  key={o.id}
                  className="cursor-pointer border-t align-top hover:bg-muted/40"
                  onClick={() => setAberta(o.id)}
                >
                  <td className="td">
                    <div className="font-mono text-xs font-semibold text-vinho">{o.numero}</div>
                    <div className="text-xs text-muted-foreground">{fmtDate(o.data)}</div>
                    {o.lacres.map((l) => (
                      <div
                        key={l.numero}
                        className={`mr-1 mt-0.5 inline-block rounded px-1.5 font-mono text-[10px] ${l.situacao === "pendente" ? "bg-warning-soft" : l.situacao === "violado" ? "bg-critical-soft" : "bg-ok-soft"}`}
                      >
                        🔒 {l.numero}
                      </div>
                    ))}
                  </td>
                  <td className="td text-xs">
                    <div>{o.papel ? `Papel ${o.papel}` : `NF ${o.nf}`}</div>
                    <div className="text-muted-foreground">{o.clienteNome}</div>
                  </td>
                  <td className="td text-xs">
                    <div>{o.motorista}</div>
                    <div className="text-muted-foreground">{o.rota}</div>
                  </td>
                  <td className="td text-xs">
                    {o.itens[0]?.nome}
                    {o.itens.length > 1 && (
                      <span className="text-muted-foreground"> +{o.itens.length - 1}</span>
                    )}
                  </td>
                  <td className="td text-xs">
                    <div>{o.origem}</div>
                    <div className="text-muted-foreground">{o.classificacao}</div>
                  </td>
                  <td className="td text-right font-mono text-xs">{reais(valorEstimado(o))}</td>
                  <td className="td text-xs">
                    <span className={`rounded px-2 py-0.5 font-semibold ${corStatus(o.status)}`}>
                      {statusLabel[o.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {sel && <Detalhe key={sel.id} o={sel} onClose={() => setAberta(null)} />}
    </AppShell>
  );
}

/* ----------------------------- Registro em etapas ----------------------------- */

const ETAPAS = ["Identificação", "Produtos", "Classificação", "Fotos e documentos", "Confirmação"];

function NovaAvaria({
  onDone,
  papelInicial,
}: {
  onDone: (id?: string) => void;
  papelInicial: string;
}) {
  const { cadastros } = useAppState();
  const [etapa, setEtapa] = useState(0);
  const [d, setD] = useState<DadosOcorrencia>({
    tipo: "avaria",
    data: agoraLocal(),
    nf: "",
    clienteCodigo: "",
    clienteNome: "",
    motorista: "",
    rota: "",
    origem: "",
    classificacao: "",
    descricao: "",
    lacres: [],
    papel: papelInicial,
    pedido: "",
    vendedor: "",
    nfDevolucao: "",
    boleto: "nao_aplicavel",
    recebidoPor: "",
    itens: [],
    anexos: [],
  });
  const [lacreTxt, setLacreTxt] = useState("");
  const [erros, setErros] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const up = <K extends keyof DadosOcorrencia>(k: K, v: DadosOcorrencia[K]) =>
    setD((x) => ({ ...x, [k]: v }));

  const addLacre = () => {
    const n = normalizarLacre(lacreTxt);
    setLacreTxt("");
    if (!n || d.lacres.some((l) => l.numero === n)) return;
    const dono = acharLacre(n);
    if (dono) return setErros([`Lacre ${n} já está na avaria ${dono.numero}.`]);
    setErros([]);
    up("lacres", [...d.lacres, novoLacre(n)]);
  };

  // Problemas de cada etapa (só deixa avançar quando a etapa está completa)
  const problemasDa = (n: number) => {
    const todos = validarOcorrencia({ ...d, data: d.data });
    const da: Record<number, RegExp> = {
      0: /data|nota fiscal|papel|cliente|motorista|rota|lacre/i,
      1: /produto|quantidade|valor/i,
      2: /origem|tipo de avaria|descrição/i,
    };
    return da[n] ? todos.filter((p) => da[n]!.test(p)) : [];
  };
  const avancar = () => {
    const p = problemasDa(etapa);
    setErros(p);
    if (!p.length) setEtapa((e) => e + 1);
  };
  const concluir = () => {
    try {
      const o = registrarOcorrencia({ ...d, data: new Date(d.data).toISOString() });
      onDone(o.id);
    } catch (e) {
      setErros((e as Error).message.split("\n"));
    }
  };

  const escolherCliente = (texto: string) => {
    const c = cadastros.clientes.find(
      (x) =>
        x.codigo === texto.trim().toUpperCase() ||
        x.nome === texto ||
        (!!x.fantasia && x.fantasia.toUpperCase() === texto.trim().toUpperCase()) ||
        (!!x.documento && texto.replace(/\D/g, "").length >= 11 && x.documento === texto.replace(/\D/g, "")),
    );
    setD((x) => ({
      ...x,
      clienteNome: c ? c.nome : texto,
      clienteCodigo: c ? c.codigo : x.clienteCodigo,
      // a loja já traz o vendedor dela (base de clientes)
      vendedor: c?.vendedor || x.vendedor,
    }));
  };

  return (
    <section className="card mb-6 p-5">
      <ol className="mb-4 flex flex-wrap gap-2 text-xs">
        {ETAPAS.map((nome, i) => (
          <li
            key={nome}
            className={`rounded-full px-3 py-1 font-medium ${i === etapa ? "bg-vinho text-white" : i < etapa ? "bg-ok-soft" : "bg-muted"}`}
          >
            {i + 1}. {nome}
          </li>
        ))}
      </ol>

      {etapa === 0 && (
        <div className="grid gap-3 md:grid-cols-3">
          <Campo rot="Código de barras do papel * (bipe)">
            <input
              className="input w-full font-mono"
              placeholder="📷 bipe o código do papel"
              value={d.papel}
              onChange={(e) => up("papel", normalizarPapel(e.target.value))}
              autoFocus={!d.papel}
            />
          </Campo>
          <Campo rot="Nº do pedido (no papel)">
            <input
              className="input w-full font-mono"
              value={d.pedido}
              onChange={(e) => up("pedido", e.target.value.trim())}
            />
          </Campo>
          <Campo rot="Nº do(s) lacre(s) — digite e Enter">
            <input
              className="input w-full font-mono"
              placeholder="📷 nº do lacre"
              value={lacreTxt}
              onChange={(e) => setLacreTxt(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addLacre()}
              onBlur={addLacre}
            />
            <div className="mt-1 flex flex-wrap gap-1">
              {d.lacres.map((l) => (
                <span
                  key={l.numero}
                  className="rounded bg-warning-soft px-2 py-0.5 font-mono text-xs"
                >
                  🔒 {l.numero}{" "}
                  <button
                    className="text-muted-foreground hover:text-critical"
                    onClick={() =>
                      up(
                        "lacres",
                        d.lacres.filter((x) => x.numero !== l.numero),
                      )
                    }
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          </Campo>
          <NotaDevolucao d={d} setD={setD} campo="nf" rotulo="NF" cliente={false} />
          <Campo rot="Data e horário *">
            <input
              type="datetime-local"
              className="input w-full"
              value={d.data}
              onChange={(e) => up("data", e.target.value)}
            />
          </Campo>
          <Campo rot="Nº da nota fiscal (se houver)">
            <input
              className="input w-full font-mono"
              value={d.nf}
              onChange={(e) => up("nf", e.target.value)}
            />
          </Campo>
          <Campo rot="Valor da NF (R$)">
            <CampoValorNf
              valor={d.valorNf}
              onChange={(v) =>
                setD((x) => {
                  const { valorNf: _, ...resto } = x;
                  return v === undefined ? resto : { ...resto, valorNf: v };
                })
              }
            />
          </Campo>
          <Campo rot="Data de emissão da NF">
            <input
              type="date"
              className="input w-full"
              value={d.emissaoNf ?? ""}
              onChange={(e) =>
                setD((x) => {
                  const { emissaoNf: _, ...resto } = x;
                  return e.target.value ? { ...resto, emissaoNf: e.target.value } : resto;
                })
              }
            />
          </Campo>
          <Campo rot="Cliente * (busque por código, razão social, fantasia ou CNPJ)">
            <ListaBusca
              value={d.clienteNome}
              onChange={escolherCliente}
              onEscolher={(o) =>
                setD((x) => ({
                  ...x,
                  clienteNome: o.valor,
                  clienteCodigo: o.detalhe?.split(" · ")[0] ?? x.clienteCodigo,
                  vendedor:
                    cadastros.clientes.find((c) => c.codigo === o.detalhe?.split(" · ")[0])?.vendedor ||
                    x.vendedor,
                }))
              }
              placeholder="Razão social, fantasia, código ou CNPJ"
              opcoes={[...cadastros.clientes]
                // ativos primeiro; inativos no Cronos também aparecem (marcados)
                .sort((a, b) => Number(b.ativo) - Number(a.ativo))
                .map((x) => ({
                  valor: x.nome,
                  rotulo: x.fantasia ? `${x.nome} (${x.fantasia})` : x.nome,
                  detalhe: `${x.codigo}${x.documento ? ` · CNPJ ${formatarCnpj(x.documento)}` : ""}${x.detalhe ? ` · ${x.detalhe}` : ""}${x.vendedor ? ` · vend. ${x.vendedor}` : ""}${x.ativo ? "" : " · inativo"}`,
                  busca: `${x.fantasia ?? ""} ${x.documento ?? ""}`,
                }))}
            />
          </Campo>
          <Campo rot="Código do cliente (quando houver)">
            <input
              className="input w-full font-mono"
              value={d.clienteCodigo}
              placeholder="ex.: C02583"
              onChange={(e) => {
                const cod = e.target.value.trim().toUpperCase();
                const c = cadastros.clientes.find((x) => x.codigo.toUpperCase() === cod);
                setD((x) => ({
                  ...x,
                  clienteCodigo: cod,
                  clienteNome: c ? c.nome : x.clienteNome,
                  vendedor: c?.vendedor || x.vendedor,
                }));
              }}
            />
          </Campo>
          <Campo rot="Vendedor (vem da loja escolhida)">
            <input
              className="input w-full"
              value={d.vendedor}
              onChange={(e) => up("vendedor", e.target.value)}
            />
          </Campo>
          <Campo rot="Motorista responsável *">
            <ListaBusca
              value={d.motorista}
              onChange={(v) => up("motorista", v)}
              opcoes={cadastros.motoristas
                .filter((x) => x.ativo)
                .map((x) => ({ valor: x.nome, rotulo: x.nome, detalhe: x.codigo }))}
            />
          </Campo>
          <Campo rot="Rota *">
            <ListaBusca
              value={d.rota}
              onChange={(v) => up("rota", v)}
              opcoes={cadastros.rotas
                .filter((x) => x.ativo)
                .map((x) => ({ valor: x.nome, rotulo: x.nome, detalhe: x.codigo }))}
            />
          </Campo>
          <p className="text-xs text-muted-foreground md:col-span-3">
            Clientes, motoristas e rotas aparecem na lista quando cadastrados em{" "}
            <Link to="/cadastros" className="underline">
              Cadastros auxiliares
            </Link>
            . Se não estiver lá, pode digitar.
          </p>
        </div>
      )}

      {etapa === 1 && <EtapaProdutos itens={d.itens} onChange={(itens) => up("itens", itens)} />}

      {etapa === 2 && (
        <div className="grid gap-3 md:grid-cols-2">
          <Campo rot="Origem da avaria *">
            <select
              className="input w-full"
              value={d.origem}
              onChange={(e) => up("origem", e.target.value)}
            >
              <option value="">Escolha…</option>
              {opcoes("origensAvaria").map((x) => (
                <option key={x.id}>{x.nome}</option>
              ))}
            </select>
          </Campo>
          <Campo rot="Tipo de avaria *">
            <select
              className="input w-full"
              value={d.classificacao}
              onChange={(e) => up("classificacao", e.target.value)}
            >
              <option value="">Escolha…</option>
              {opcoes("tiposAvaria").map((x) => (
                <option key={x.id}>{x.nome}</option>
              ))}
            </select>
          </Campo>
          <label className="text-sm md:col-span-2">
            <span className="text-muted-foreground">Descrição detalhada *</span>
            <textarea
              className="input mt-1 w-full"
              rows={3}
              value={d.descricao}
              onChange={(e) => up("descricao", e.target.value)}
              placeholder="O que aconteceu, como foi encontrado, quem estava presente…"
            />
          </label>
        </div>
      )}

      {etapa === 3 && (
        <EnviarAnexos
          anexos={d.anexos}
          enviando={enviando}
          onAdd={async (files) => {
            setEnviando(true);
            try {
              const novos = await Promise.all(files.map(guardarAnexo));
              up("anexos", [...d.anexos, ...novos]);
            } catch (e) {
              setErros([(e as Error).message]);
            }
            setEnviando(false);
          }}
          onRemove={(id) =>
            up(
              "anexos",
              d.anexos.filter((a) => a.id !== id),
            )
          }
        />
      )}

      {etapa === 4 && (
        <div className="space-y-2 text-sm">
          <p>
            <b>{d.papel ? `Papel ${d.papel}` : `NF ${d.nf}`}</b>
            {d.pedido && ` · pedido ${d.pedido}`}
            {d.nf && d.papel && ` · NF ${d.nf}`} · {d.clienteNome}
            {d.vendedor && ` · vend. ${d.vendedor}`} · {new Date(d.data).toLocaleString("pt-BR")} ·{" "}
            {d.motorista} · {d.rota}
          </p>
          <p>
            <b>{d.origem}</b> · {d.classificacao}
          </p>
          <p>
            Lacre(s):{" "}
            <b className="font-mono">{d.lacres.map((l) => l.numero).join(", ") || "nenhum"}</b>
            {d.papel && (
              <>
                {" "}
                · papel <b className="font-mono">{d.papel}</b>
              </>
            )}{" "}
            · ficam <b>pendentes</b> até a conferência
          </p>
          <ul className="list-disc pl-5">
            {d.itens.map((i) => (
              <li key={i.codigo}>
                {i.nome}: {fmt(i.quantidade, 2)} {i.unidade} ({i.total ? "total" : "parcial"})
                {i.valorUnit != null && ` · ${reais(valorItem(i)!)}`}
              </li>
            ))}
          </ul>
          <p>
            Valor estimado: <b>{reais(valorEstimado(d))}</b> · {d.anexos.length} anexo(s)
          </p>
          <p className="text-muted-foreground">{d.descricao}</p>
        </div>
      )}

      {erros.length > 0 && (
        <ul className="mt-3 rounded bg-critical-soft p-3 text-sm text-critical">
          {erros.map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {etapa > 0 && (
          <button
            className="btn-secondary"
            onClick={() => {
              setErros([]);
              setEtapa((e) => e - 1);
            }}
          >
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>
        )}
        {etapa < 4 ? (
          <button className="btn-primary" onClick={avancar} disabled={enviando}>
            Avançar <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button className="btn-primary" onClick={concluir}>
            <Check className="h-4 w-4" /> Confirmar e registrar
          </button>
        )}
        <button
          className="btn-secondary"
          onClick={() => confirm("Descartar este registro?") && onDone()}
        >
          Cancelar
        </button>
      </div>
    </section>
  );
}

/** Etapa 2: produtos avariados (bipe, código ou 150* + bipe). */
function EtapaProdutos({
  itens,
  onChange,
}: {
  itens: ItemOcorrencia[];
  onChange: (i: ItemOcorrencia[]) => void;
}) {
  const { precos } = useAppState();
  const [termoAtual, setTermo] = useState("");
  const termo = termoAtual;
  const [msg, setMsg] = useState("");
  // Produto que não existe: abre o cadastro manual em vez de só avisar.
  const [cadastro, setCadastro] = useState<string | null>(null);
  // Foco na bancada (mesmo padrão da Conferência): depois de incluir o
  // produto, o cursor vai direto para a quantidade dele; Enter na quantidade
  // grava e volta para bipar o próximo produto.
  const refProduto = useRef<HTMLInputElement>(null);
  const refQtd = useRef<Record<string, HTMLInputElement | null>>({});
  const focarQtd = (codigo: string) =>
    setTimeout(() => {
      const el = refQtd.current[codigo];
      el?.focus();
      el?.select();
    }, 50);
  const incluir = (texto?: string) => {
    const termo = texto ?? termoAtual;
    setMsg("");
    const m = lerComMultiplicador(termo);
    if (m && m.erro !== null) return setMsg(m.erro);
    const lido =
      m ??
      (() => {
        const l = lerCodigo(termo);
        return l ? { produto: l.produto, qtdSistema: 1 } : null;
      })();
    if (!lido) {
      setMsg(`Código "${termo}" não encontrado. Cadastre o produto abaixo para incluir.`);
      setCadastro(termo);
      return;
    }
    const p = lido.produto;
    const existente = itens.find((i) => i.codigo === p.codigo);
    onChange(
      existente
        ? itens.map((i) =>
            i.codigo === p.codigo
              ? { ...i, quantidade: +(i.quantidade + lido.qtdSistema).toFixed(4) }
              : i,
          )
        : [
            ...itens,
            {
              codigo: p.codigo,
              nome: p.nome,
              unidade: p.unidade,
              quantidade: lido.qtdSistema,
              total: true,
              valorUnit: p.preco ?? precos[p.codigo] ?? null, // preço da Tabela do Cronos ou do mapa de preços, quando importado
            },
          ],
    );
    setTermo("");
    focarQtd(p.codigo);
  };
  const muda = (codigo: string, parcial: Partial<ItemOcorrencia>) =>
    onChange(itens.map((i) => (i.codigo === codigo ? { ...i, ...parcial } : i)));
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <CampoProduto
          inputRef={refProduto}
          className="input w-96 max-w-full font-mono"
          placeholder="📷 Bipe, digite o código ou o nome do produto"
          value={termo}
          onChange={setTermo}
          onEscolher={(c) => incluir(c)}
          onCadastrarNovo={(t) => {
            setCadastro(t);
            setMsg(`Código "${t}" não encontrado. Cadastre o produto abaixo para incluir.`);
          }}
          onKeyDown={(e) => e.key === "Enter" && incluir()}
          autoFocus
        />
        <button className="btn-primary" onClick={() => incluir()}>
          Incluir
        </button>
      </div>
      {msg && <p className="mt-2 text-sm text-critical">{msg}</p>}
      {cadastro !== null && (
        <FormularioProdutoManual
          termo={cadastro}
          onSalvar={(p) => {
            setCadastro(null);
            incluir(p.codigo);
          }}
          onCancelar={() => setCadastro(null)}
        />
      )}
      <table className="mt-3 w-full text-sm">
        <thead className="bg-muted">
          <tr>
            <th className="th">Produto</th>
            <th className="th text-right">Quantidade</th>
            <th className="th">Avaria</th>
            <th className="th text-right">Valor unitário (se souber)</th>
            <th className="th text-right">Valor estimado</th>
            <th className="th" />
          </tr>
        </thead>
        <tbody>
          {itens.length === 0 && (
            <tr>
              <td colSpan={6} className="td py-6 text-center text-muted-foreground">
                Bipe os produtos avariados.
              </td>
            </tr>
          )}
          {itens.map((i) => (
            <tr key={i.codigo} className="border-t">
              <td className="td">
                {i.nome}
                <div className="font-mono text-xs text-muted-foreground">{i.codigo}</div>
              </td>
              <td className="td text-right">
                <input
                  ref={(el) => {
                    refQtd.current[i.codigo] = el;
                  }}
                  className="input w-24 py-1 text-right font-mono"
                  inputMode="decimal"
                  defaultValue={String(i.quantidade).replace(".", ",")}
                  onBlur={(e) =>
                    muda(i.codigo, { quantidade: lerValorReais(e.target.value) ?? 0 })
                  }
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    // Enter na quantidade: grava (onBlur) e volta para bipar o próximo
                    e.currentTarget.blur();
                    setTimeout(() => refProduto.current?.focus(), 50);
                  }}
                />{" "}
                <span className="text-xs">{i.unidade}</span>
              </td>
              <td className="td">
                <select
                  className="input py-1 text-xs"
                  value={i.total ? "t" : "p"}
                  onChange={(e) => muda(i.codigo, { total: e.target.value === "t" })}
                >
                  <option value="t">Total</option>
                  <option value="p">Parcial</option>
                </select>
              </td>
              <td className="td text-right">
                <input
                  className="input w-28 py-1 text-right font-mono"
                  inputMode="decimal"
                  placeholder="R$"
                  defaultValue={i.valorUnit == null ? "" : String(i.valorUnit).replace(".", ",")}
                  onBlur={(e) =>
                    muda(i.codigo, { valorUnit: lerValorReais(e.target.value) ?? null })
                  }
                />
              </td>
              <td className="td text-right font-mono text-xs">
                {valorItem(i) == null ? "—" : reais(valorItem(i)!)}
              </td>
              <td className="td text-right">
                <button
                  className="text-xs text-muted-foreground hover:text-critical"
                  onClick={() => onChange(itens.filter((x) => x.codigo !== i.codigo))}
                >
                  remover
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ----------------------------- Detalhe e linha do tempo ----------------------------- */

function Detalhe({ o, onClose }: { o: Ocorrencia; onClose: () => void }) {
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const fechada = o.status === "concluida" || o.status === "cancelada";
  const fazer = (fn: () => void) => {
    try {
      fn();
      setErro("");
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <aside
        className="mv-entrar flex h-full w-full max-w-2xl flex-col gap-4 overflow-y-auto bg-card p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-mono text-sm font-bold text-vinho">{o.numero}</div>
            <h2 className="text-lg font-bold">
              NF {o.nf} · {o.clienteNome}
            </h2>
            <div className="text-xs text-muted-foreground">
              {fmtDate(o.data)} · {o.motorista} · {o.rota} · registrado por {o.criadoPor}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              className="btn-secondary py-1 text-xs"
              onClick={() => void baixarPdfOcorrencia(o)}
            >
              <Download className="h-4 w-4" /> PDF desta{" "}
              {o.tipo === "avaria" ? "avaria" : "devolução"}
            </button>
            <button
              className="text-muted-foreground hover:text-foreground"
              onClick={onClose}
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={`rounded px-2 py-0.5 font-semibold ${corStatus(o.status)}`}>
            {statusLabel[o.status]}
          </span>
          <span>
            {o.origem} · {o.classificacao}
          </span>
          <span className="ml-auto font-semibold">Estimado: {reais(valorEstimado(o))}</span>
        </div>

        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="th">Produto</th>
              <th className="th text-right">Qtd.</th>
              <th className="th">Avaria</th>
              <th className="th text-right">Valor</th>
            </tr>
          </thead>
          <tbody>
            {o.itens.map((i) => (
              <tr key={i.codigo} className="border-t">
                <td className="td">
                  {i.nome}{" "}
                  <span className="font-mono text-xs text-muted-foreground">{i.codigo}</span>
                </td>
                <td className="td text-right font-mono">
                  {fmt(i.quantidade, 2)} {i.unidade}
                </td>
                <td className="td text-xs">{i.total ? "Total" : "Parcial"}</td>
                <td className="td text-right font-mono text-xs">
                  {valorItem(i) == null ? "—" : reais(valorItem(i)!)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="rounded bg-muted p-3 text-sm">{o.descricao}</p>

        <Lacres o={o} fechada={fechada} onErro={setErro} />

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Fotos e documentos
          </h3>
          <Galeria anexos={o.anexos} />
          {!fechada && (
            <div className="mt-2">
              <EnviarAnexos
                anexos={[]}
                enviando={enviando}
                onAdd={async (files) => {
                  setEnviando(true);
                  try {
                    anexar(o.id, await Promise.all(files.map(guardarAnexo)));
                  } catch (e) {
                    setErro((e as Error).message);
                  }
                  setEnviando(false);
                }}
              />
            </div>
          )}
        </div>

        {!fechada && (
          <div className="grid gap-2 rounded-lg border p-3 text-sm md:grid-cols-2">
            <label>
              <span className="text-muted-foreground">Mudar situação</span>
              <select
                className="input mt-1 w-full"
                value=""
                onChange={(e) => {
                  const st = e.target.value as StatusOcorrencia;
                  if (!st) return;
                  if (st === "cancelada") {
                    const m = prompt("Motivo do cancelamento:");
                    if (m) fazer(() => mudarStatus(o.id, st, m));
                  } else fazer(() => mudarStatus(o.id, st, nota));
                  setNota("");
                }}
              >
                <option value="">Escolha…</option>
                {(Object.keys(statusLabel) as StatusOcorrencia[])
                  .filter((k) => k !== o.status && k !== "nova")
                  .map((k) => (
                    <option key={k} value={k}>
                      {statusLabel[k]}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <span className="text-muted-foreground">Anotação (vai para a linha do tempo)</span>
              <div className="mt-1 flex gap-2">
                <input
                  className="input w-full"
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === "Enter" &&
                    fazer(() => {
                      anotar(o.id, nota);
                      setNota("");
                    })
                  }
                />
                <button
                  className="btn-secondary"
                  onClick={() =>
                    fazer(() => {
                      anotar(o.id, nota);
                      setNota("");
                    })
                  }
                >
                  Anotar
                </button>
              </div>
            </label>
          </div>
        )}
        {erro && <p className="text-sm text-critical">{erro}</p>}

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Linha do tempo
          </h3>
          <ol className="mt-2 space-y-2 border-l-2 border-vinho/30 pl-4 text-sm">
            {[...o.historico].reverse().map((h, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-vinho" />
                <div className="text-xs text-muted-foreground">
                  {fmtDate(h.data)} · <b>{h.usuario}</b>
                </div>
                <div>{h.acao}</div>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </div>
  );
}

/** Lacres da avaria: conferir (íntegro / violado) e incluir mais. */
function Lacres({
  o,
  fechada,
  onErro,
}: {
  o: Ocorrencia;
  fechada: boolean;
  onErro: (m: string) => void;
}) {
  const [novo, setNovo] = useState("");
  const tentar = (fn: () => void) => {
    try {
      fn();
      onErro("");
    } catch (e) {
      onErro((e as Error).message);
    }
  };
  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
        Lacres
        {o.papel && (
          <span className="normal-case">
            {" "}
            · papel de avaria <b className="font-mono">{o.papel}</b>
            {o.pedido && (
              <>
                {" "}
                · pedido <b className="font-mono">{o.pedido}</b>
              </>
            )}
            {o.vendedor && <> · vendedor {o.vendedor}</>}
          </span>
        )}
      </h3>
      {o.lacres.length === 0 && (
        <p className="mt-1 text-sm text-muted-foreground">Nenhum lacre informado.</p>
      )}
      <ul className="mt-2 space-y-1">
        {o.lacres.map((l) => (
          <li key={l.numero} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono font-semibold">🔒 {l.numero}</span>
            <span
              className={`rounded px-2 py-0.5 text-xs font-semibold ${l.situacao === "pendente" ? "bg-warning-soft" : l.situacao === "violado" ? "bg-critical-soft" : "bg-ok-soft"}`}
            >
              {lacreLabel[l.situacao]}
            </span>
            {l.conferidoEm && (
              <span className="text-xs text-muted-foreground">
                {fmtDate(l.conferidoEm)} · {l.conferidoPor}
              </span>
            )}
            {l.situacao === "pendente" && !fechada && (
              <>
                <button
                  className="btn-secondary py-0.5 text-xs"
                  onClick={() => tentar(() => conferirLacre(o.id, l.numero, "conferido"))}
                >
                  <Check className="h-4 w-4" /> Conferido (íntegro)
                </button>
                <button
                  className="btn-secondary py-0.5 text-xs"
                  onClick={() => {
                    const m = prompt(`Lacre ${l.numero} violado. O que foi encontrado?`);
                    if (m !== null) tentar(() => conferirLacre(o.id, l.numero, "violado", m));
                  }}
                >
                  <TriangleAlert className="h-4 w-4" /> Violado
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {!fechada && (
        <input
          className="input mt-2 w-48 py-1 font-mono text-sm"
          placeholder="📷 incluir lacre"
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          onKeyDown={(e) =>
            e.key === "Enter" &&
            tentar(() => {
              incluirLacre(o.id, novo);
              setNovo("");
            })
          }
        />
      )}
    </div>
  );
}
