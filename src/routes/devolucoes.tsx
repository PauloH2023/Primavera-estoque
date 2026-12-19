/**
 * ============================================================================
 * Tela: Devoluções (recebimento físico e triagem)
 * ----------------------------------------------------------------------------
 * Registro em 5 etapas:
 *   1. Identificação (NF de origem, NF/documento da devolução, cliente,
 *      motorista, rota, motivo, boleto)
 *   2. Produtos (bipe, código ou 150* + bipe; quantidade da NF)
 *   3. Triagem (quantidade conferida, embalagem, condição, para onde vai)
 *   4. Fotos e documentos   5. Confirmação
 *
 * REGRA: mercadoria devolvida NUNCA volta direto ao estoque disponível.
 * A triagem só manda para análise, decisão comercial/financeira, liberação,
 * bloqueio ou perda. A liberação acontece na destinação, com aprovação.
 * Divergência entre a NF e o conferido fica marcada e vai para a linha do tempo.
 * ============================================================================
 */
import { CampoValorNf, lerValorReais } from "@/components/CampoValorNf";
import { GraficosOcorrencias } from "@/components/GraficosOcorrencias";
import { NotaDevolucao } from "@/components/NotaDevolucao";
import { ListaBusca } from "@/components/ListaBusca";
import { ArrowLeft, ArrowRight, Check, Download, Plus } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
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
} from "@/components/OcorrenciaUI";
import { guardarAnexo } from "@/lib/anexos";
import { opcoes } from "@/lib/cadastros";
import { lerCodigo, lerComMultiplicador } from "@/lib/operacao";
import {
  anexar,
  anotar,
  boletoLabel,
  condicaoLabel,
  divergentes,
  mudarBoleto,
  mudarStatus,
  registrarOcorrencia,
  statusLabel,
  triagemLabel,
  validarOcorrencia,
  type DadosOcorrencia,
} from "@/lib/ocorrencias";
import {
  fmt,
  fmtDate,
  useAppState,
  type ItemOcorrencia,
  type Ocorrencia,
  type SituacaoTriagem,
  type StatusBoleto,
  type StatusOcorrencia,
} from "@/lib/store";

const reaisNf = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const Route = createFileRoute("/devolucoes")({
  head: () => ({
    meta: [
      { title: "Devoluções — Primavera Estoque" },
      { name: "description", content: "Recebimento, triagem e acompanhamento de devoluções." },
      { property: "og:title", content: "Devoluções — Primavera Estoque" },
      { property: "og:description", content: "Recebimento, triagem e acompanhamento de devoluções." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Devolucoes,
});

const BOLETOS = Object.keys(boletoLabel) as StatusBoleto[];
const TRIAGEM = Object.keys(triagemLabel) as SituacaoTriagem[];

function Devolucoes() {
  const s = useAppState();
  const [novo, setNovo] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<"abertas" | "todas" | StatusOcorrencia>("abertas");
  const [boleto, setBoleto] = useState<"" | StatusBoleto>("");
  const devs = s.ocorrencias.filter((o) => o.tipo === "devolucao");
  const lista = useMemo(
    () =>
      devs.filter(
        (o) =>
          (filtro === "todas" ||
            (filtro === "abertas" ? ABERTAS.includes(o.status) : o.status === filtro)) &&
          (!boleto || o.boleto === boleto) &&
          (!q ||
            `${o.numero} ${o.nf} ${o.nfDevolucao} ${o.clienteNome} ${o.clienteCodigo} ${o.motorista} ${o.rota} ${o.classificacao} ${o.itens.map((i) => `${i.codigo} ${i.nome}`).join(" ")}`
              .toLowerCase()
              .includes(q.toLowerCase())),
      ),
    [devs, filtro, boleto, q],
  );
  const abertas = devs.filter((o) => ABERTAS.includes(o.status));
  const sel = aberta ? s.ocorrencias.find((o) => o.id === aberta) : undefined;

  const exportar = (pdf = false) => {
    const linhas = lista.flatMap((o) =>
      o.itens.map((i) => ({
        Número: o.numero,
        Data: fmtDate(o.data),
        "NF origem": o.nf,
        "NF devolução": o.nfDevolucao,
        "Valor da NF": o.valorNf ?? "",
        "Emissão da NF": o.emissaoNf ? o.emissaoNf.split("-").reverse().join("/") : "",
        "Cód. cliente": o.clienteCodigo,
        Cliente: o.clienteNome,
        Motorista: o.motorista,
        Rota: o.rota,
        Motivo: o.classificacao,
        Código: i.codigo,
        Produto: i.nome,
        "Qtd. NF": i.quantidade,
        "Qtd. conferida": i.qtdConferida ?? "",
        Unidade: i.unidade,
        Embalagem: i.embalagem === "danificada" ? "Danificada" : "Íntegra",
        Condição: i.condicao ? condicaoLabel[i.condicao] : "",
        Triagem: i.destino ? triagemLabel[i.destino] : "",
        Boleto: boletoLabel[o.boleto],
        Situação: statusLabel[o.status],
        "Recebido por": o.recebidoPor,
      })),
    );
    if (pdf)
      return baixarPdfLista(
        "Devoluções",
        linhas,
        "devolucoes",
        `Situação: ${filtro === "abertas" ? "em aberto" : filtro === "todas" ? "todas" : statusLabel[filtro]}${boleto ? ` · Boleto: ${boletoLabel[boleto]}` : ""}${q ? ` · Busca: ${q}` : ""}`,
      );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "Devoluções");
    XLSX.writeFile(wb, `devolucoes-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const emAnalise = abertas.flatMap((o) => o.itens).length;

  return (
    <AppShell
      title="↩️ Devoluções"
      actions={
        <>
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
          <button className="btn-primary" onClick={() => setNovo((v) => !v)}>
            <Plus className="h-4 w-4" /> Receber devolução
          </button>
        </>
      }
    >
      <p className="mb-4 rounded bg-secondary p-3 text-sm">
        🔒 Mercadoria devolvida <b>não volta sozinha</b> ao estoque disponível: depois da triagem
        ela fica em análise, bloqueada ou aguardando decisão até a <b>destinação aprovada</b>.
      </p>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Indicador
          titulo="Devoluções em aberto"
          valor={String(abertas.length)}
          onClick={() => setFiltro("abertas")}
        />
        <Indicador titulo="Itens fora do disponível" valor={String(emAnalise)} />
        <Indicador
          titulo="Aguardando Comercial"
          valor={String(devs.filter((o) => o.status === "aguardando_comercial").length)}
          onClick={() => setFiltro("aguardando_comercial")}
        />
        <Indicador
          titulo="Boleto pendente / em análise"
          valor={String(
            abertas.filter((o) => o.boleto === "pendente_emissao" || o.boleto === "em_analise")
              .length,
          )}
          onClick={() => setBoleto("pendente_emissao")}
        />
      </div>

      <GraficosOcorrencias ocorrencias={devs} tipo="devolucao" />

      {novo && (
        <NovaDevolucao
          onDone={(id) => {
            setNovo(false);
            if (id) setAberta(id);
          }}
        />
      )}

      <section className="card">
        <div className="card-head flex-wrap">
          <h2 className="font-bold">Devoluções · {lista.length}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input
              className="input w-72 py-1"
              placeholder="🔎 Nº, NF, cliente, produto…"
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
              value={boleto}
              onChange={(e) => setBoleto(e.target.value as "" | StatusBoleto)}
            >
              <option value="">Boleto: todos</option>
              {BOLETOS.map((b) => (
                <option key={b} value={b}>
                  {boletoLabel[b]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="th">Nº / data</th>
                <th className="th">NF / cliente</th>
                <th className="th">Motorista / rota</th>
                <th className="th">Produtos</th>
                <th className="th">Motivo</th>
                <th className="th">Boleto</th>
                <th className="th">Situação</th>
              </tr>
            </thead>
            <tbody>
              {lista.length === 0 && (
                <tr>
                  <td colSpan={7} className="td py-10 text-center text-muted-foreground">
                    Nenhuma devolução neste filtro. Use <b>➕ Receber devolução</b>.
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
                  </td>
                  <td className="td text-xs">
                    <div>NF {o.nf}</div>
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
                    {divergentes(o.itens).length > 0 && (
                      <div className="font-semibold text-critical">⚠ divergência</div>
                    )}
                  </td>
                  <td className="td text-xs">{o.classificacao}</td>
                  <td className="td text-xs">{boletoLabel[o.boleto]}</td>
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

const ETAPAS = ["Identificação", "Produtos", "Triagem", "Fotos e documentos", "Confirmação"];

function NovaDevolucao({ onDone }: { onDone: (id?: string) => void }) {
  const { cadastros, rules } = useAppState();
  const [etapa, setEtapa] = useState(0);
  const [d, setD] = useState<DadosOcorrencia>({
    tipo: "devolucao",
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
    papel: "",
    pedido: "",
    vendedor: "",
    nfDevolucao: "",
    boleto: "nao_aplicavel",
    recebidoPor: rules.usuario || "",
    itens: [],
    anexos: [],
  });
  const [erros, setErros] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const up = <K extends keyof DadosOcorrencia>(k: K, v: DadosOcorrencia[K]) =>
    setD((x) => ({ ...x, [k]: v }));

  const problemasDa = (n: number) => {
    const todos = validarOcorrencia(d);
    const da: Record<number, RegExp> = {
      0: /data|nota fiscal|cliente|motorista|rota|motivo|recebeu/i,
      1: /pelo menos um produto|quantidade precisa/i,
      2: /conferida|condição|triagem/i,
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
  const difs = divergentes(d.itens);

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
          <NotaDevolucao d={d} setD={setD} />
          <Campo rot="Data e horário do recebimento *">
            <input
              type="datetime-local"
              className="input w-full"
              value={d.data}
              onChange={(e) => up("data", e.target.value)}
            />
          </Campo>
          <Campo rot="NF de origem *">
            <input
              className="input w-full font-mono"
              value={d.nf}
              onChange={(e) => up("nf", e.target.value)}
              autoFocus
            />
          </Campo>
          <Campo rot="NF / documento fiscal da devolução">
            <input
              className="input w-full font-mono"
              value={d.nfDevolucao}
              onChange={(e) => up("nfDevolucao", e.target.value)}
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
          <Campo rot="Motivo da devolução *">
            <select
              className="input w-full"
              value={d.classificacao}
              onChange={(e) => up("classificacao", e.target.value)}
            >
              <option value="">Escolha…</option>
              {opcoes("motivosDevolucao").map((x) => (
                <option key={x.id}>{x.nome}</option>
              ))}
            </select>
          </Campo>
          <Campo rot="Motorista *">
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
          <Campo rot="Recebido por *">
            <input
              className="input w-full"
              value={d.recebidoPor}
              onChange={(e) => up("recebidoPor", e.target.value)}
            />
          </Campo>
          <Campo rot="Situação do boleto (o Financeiro pode atualizar depois)">
            <select
              className="input w-full"
              value={d.boleto}
              onChange={(e) => up("boleto", e.target.value as StatusBoleto)}
            >
              {BOLETOS.map((b) => (
                <option key={b} value={b}>
                  {boletoLabel[b]}
                </option>
              ))}
            </select>
          </Campo>
          <label className="text-sm md:col-span-2">
            <span className="text-muted-foreground">Observação</span>
            <input
              className="input mt-1 w-full"
              value={d.descricao}
              onChange={(e) => up("descricao", e.target.value)}
            />
          </label>
          <p className="text-xs text-muted-foreground md:col-span-3">
            Clientes, motoristas, rotas e motivos vêm de{" "}
            <Link to="/cadastros" className="underline">
              Cadastros auxiliares
            </Link>
            .
          </p>
        </div>
      )}

      {etapa === 1 && <Produtos itens={d.itens} onChange={(itens) => up("itens", itens)} />}
      {etapa === 2 && <Triagem itens={d.itens} onChange={(itens) => up("itens", itens)} />}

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
            <b>NF {d.nf}</b>
            {d.nfDevolucao && <> · devolução {d.nfDevolucao}</>}
            {d.valorNf !== undefined && <> · valor {reaisNf(d.valorNf)}</>} · {d.clienteNome} ·{" "}
            {new Date(d.data).toLocaleString("pt-BR")} · {d.motorista} · {d.rota}
          </p>
          <p>
            Motivo: <b>{d.classificacao}</b> · Boleto: <b>{boletoLabel[d.boleto]}</b> · recebido por{" "}
            {d.recebidoPor}
          </p>
          <ul className="list-disc pl-5">
            {d.itens.map((i) => (
              <li key={i.codigo}>
                {i.nome}: NF {fmt(i.quantidade, 2)} · conferido{" "}
                <b className={i.qtdConferida !== i.quantidade ? "text-critical" : ""}>
                  {fmt(i.qtdConferida ?? 0, 2)}
                </b>{" "}
                {i.unidade} → <b>{i.destino ? triagemLabel[i.destino] : "?"}</b>
              </li>
            ))}
          </ul>
          {difs.length > 0 && (
            <p className="font-semibold text-critical">
              ⚠ Divergência entre NF e conferido em {difs.length} item(ns): ficará registrada.
            </p>
          )}
          <p>{d.anexos.length} anexo(s)</p>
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
            <Check className="h-4 w-4" /> Confirmar recebimento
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

/** Etapa 2: produtos da NF (bipe, código ou 150* + bipe). */
function Produtos({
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
    const ex = itens.find((i) => i.codigo === p.codigo);
    onChange(
      ex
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
            <th className="th text-right">Quantidade na NF</th>
            <th className="th" />
          </tr>
        </thead>
        <tbody>
          {itens.length === 0 && (
            <tr>
              <td colSpan={3} className="td py-6 text-center text-muted-foreground">
                Bipe os produtos devolvidos.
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
                    onChange(
                      itens.map((x) =>
                        x.codigo === i.codigo
                          ? { ...x, quantidade: lerValorReais(e.target.value) ?? 0 }
                          : x,
                      ),
                    )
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

/** Etapa 3: triagem de cada item (conferido, embalagem, condição, destino). */
function Triagem({
  itens,
  onChange,
}: {
  itens: ItemOcorrencia[];
  onChange: (i: ItemOcorrencia[]) => void;
}) {
  const muda = (codigo: string, p: Partial<ItemOcorrencia>) =>
    onChange(itens.map((i) => (i.codigo === codigo ? { ...i, ...p } : i)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted">
          <tr>
            <th className="th">Produto</th>
            <th className="th text-right">NF</th>
            <th className="th text-right">Conferido</th>
            <th className="th">Embalagem</th>
            <th className="th">Produto</th>
            <th className="th">Para onde vai</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((i) => {
            const div = i.qtdConferida != null && i.qtdConferida !== i.quantidade;
            return (
              <tr key={i.codigo} className={`border-t ${div ? "bg-critical-soft/40" : ""}`}>
                <td className="td">{i.nome}</td>
                <td className="td text-right font-mono">
                  {fmt(i.quantidade, 2)} {i.unidade}
                </td>
                <td className="td text-right">
                  <input
                    className="input w-24 py-1 text-right font-mono"
                    inputMode="decimal"
                    defaultValue={
                      i.qtdConferida == null ? "" : String(i.qtdConferida).replace(".", ",")
                    }
                    onBlur={(e) => {
                      const t = e.target.value.trim();
                      muda(i.codigo, {
                        qtdConferida: t === "" ? null : Number(t.replace(",", ".")),
                      });
                    }}
                  />
                  {div && <div className="text-[10px] font-semibold text-critical">divergente</div>}
                </td>
                <td className="td">
                  <select
                    className="input py-1 text-xs"
                    value={i.embalagem ?? ""}
                    onChange={(e) =>
                      muda(i.codigo, {
                        embalagem: (e.target.value || undefined) as ItemOcorrencia["embalagem"],
                      })
                    }
                  >
                    <option value="">Escolha…</option>
                    <option value="integra">Íntegra</option>
                    <option value="danificada">Danificada</option>
                  </select>
                </td>
                <td className="td">
                  <select
                    className="input py-1 text-xs"
                    value={i.condicao ?? ""}
                    onChange={(e) =>
                      muda(i.codigo, {
                        condicao: (e.target.value || undefined) as ItemOcorrencia["condicao"],
                      })
                    }
                  >
                    <option value="">Escolha…</option>
                    {(Object.keys(condicaoLabel) as (keyof typeof condicaoLabel)[]).map((k) => (
                      <option key={k} value={k}>
                        {condicaoLabel[k]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="td">
                  <select
                    className="input py-1 text-xs"
                    value={i.destino ?? ""}
                    onChange={(e) =>
                      muda(i.codigo, { destino: (e.target.value || undefined) as SituacaoTriagem })
                    }
                  >
                    <option value="">Escolha…</option>
                    {TRIAGEM.map((k) => (
                      <option key={k} value={k}>
                        {triagemLabel[k]}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        "Liberada para retorno ao estoque" não aparece aqui: só é possível na destinação, com
        aprovação. Se o produto estiver avariado, registre também em{" "}
        <Link to="/avarias" className="underline">
          Avarias
        </Link>
        .
      </p>
    </div>
  );
}

/* ----------------------------- Detalhe ----------------------------- */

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
              {fmtDate(o.data)} · {o.motorista} · {o.rota} · recebido por {o.recebidoPor}
              {o.nfDevolucao && ` · NF devolução ${o.nfDevolucao}`}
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
          <span>Motivo: {o.classificacao}</span>
        </div>

        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="th">Produto</th>
              <th className="th text-right">NF / conferido</th>
              <th className="th">Condição</th>
              <th className="th">Triagem</th>
            </tr>
          </thead>
          <tbody>
            {o.itens.map((i) => (
              <tr key={i.codigo} className="border-t">
                <td className="td">
                  {i.nome}{" "}
                  <span className="font-mono text-xs text-muted-foreground">{i.codigo}</span>
                </td>
                <td className="td text-right font-mono text-xs">
                  {fmt(i.quantidade, 2)} /{" "}
                  <b className={i.qtdConferida !== i.quantidade ? "text-critical" : ""}>
                    {fmt(i.qtdConferida ?? 0, 2)}
                  </b>{" "}
                  {i.unidade}
                </td>
                <td className="td text-xs">
                  {i.embalagem === "danificada" ? "Embalagem danificada" : "Embalagem íntegra"} ·{" "}
                  {i.condicao ? condicaoLabel[i.condicao] : "—"}
                </td>
                <td className="td text-xs">{i.destino ? triagemLabel[i.destino] : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {o.descricao && <p className="rounded bg-muted p-3 text-sm">{o.descricao}</p>}

        <div className="grid gap-2 rounded-lg border p-3 text-sm md:grid-cols-2">
          <label>
            <span className="text-muted-foreground">Financeiro · situação do boleto</span>
            <select
              className="input mt-1 w-full"
              value={o.boleto}
              onChange={(e) => fazer(() => mudarBoleto(o.id, e.target.value as StatusBoleto, nota))}
            >
              {BOLETOS.map((b) => (
                <option key={b} value={b}>
                  {boletoLabel[b]}
                </option>
              ))}
            </select>
          </label>
          {!fechada && (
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
          )}
          <label className="md:col-span-2">
            <span className="text-muted-foreground">
              Anotação (Logística, Comercial ou Financeiro — vai para a linha do tempo)
            </span>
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
        {erro && <p className="text-sm text-critical">{erro}</p>}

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
