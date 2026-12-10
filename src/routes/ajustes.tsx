/**
 * ============================================================================
 * Tela: Ajustes com motivo (fluxo auditável)
 * ----------------------------------------------------------------------------
 *   PENDENTE  → precisa escolher o MOTIVO e aprovar (ou rejeitar)
 *   APROVADO  → liberado para o auxiliar corrigir no Chronos
 *   LANÇADO   → já corrigido no Chronos (fim do fluxo)
 *   REJEITADO → não será corrigido (ex.: erro de contagem)
 *
 * Todo passo grava data, usuário e ação no histórico do ajuste.
 * O app NÃO altera o Chronos: a correção é feita no ERP por quem tem acesso.
 * ============================================================================
 */
import { Download, Plus } from "lucide-react";
import { CampoProduto } from "@/components/CampoProduto";
import { FormularioProdutoManual } from "@/components/FormularioProdutoManual";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { baixarPdfLista } from "@/lib/pdfPadrao";
import { AppShell } from "@/components/AppShell";
import { acharProduto, criarAjusteManual, lerComMultiplicador, moverAjuste } from "@/lib/operacao";
import {
  fmt,
  fmtDate,
  MOTIVOS_AJUSTE,
  useAppState,
  type Ajuste,
  type MotivoAjuste,
} from "@/lib/store";

export const Route = createFileRoute("/ajustes")({
  head: () => ({
    meta: [
      { title: "Ajustes de estoque — Primavera Estoque" },
      {
        name: "description",
        content: "Registro auditável de ajustes com motivo antes de corrigir no Chronos.",
      },
    ],
  }),
  component: Ajustes,
});

const ABAS: { status: Ajuste["status"]; label: string }[] = [
  { status: "pendente", label: "⏳ Pendentes" },
  { status: "aprovado", label: "✅ Aprovados (lançar no Chronos)" },
  { status: "lancado", label: "🧾 Lançados" },
  { status: "rejeitado", label: "✖ Rejeitados" },
];

const origemLabel: Record<Ajuste["origem"], string> = {
  conferencia: "Conferência",
  inventario: "Inventário",
  producao: "Produção",
  manual: "Manual",
};

function Ajustes() {
  const s = useAppState();
  const [aba, setAba] = useState<Ajuste["status"]>("pendente");
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const lista = useMemo(() => s.ajustes.filter((a) => a.status === aba), [s.ajustes, aba]);
  const cont = (st: Ajuste["status"]) => s.ajustes.filter((a) => a.status === st).length;

  // Planilha dos aprovados: facilita lançar no Chronos item por item
  const exportar = (pdf = false) => {
    const linhas = lista.map((a) => ({
      Código: a.codigo,
      Produto: a.nome,
      Unidade: a.unidade,
      Sistema: a.sistema,
      Físico: a.fisico,
      Diferença: a.diferenca,
      Motivo: a.motivo ?? "",
      Origem: origemLabel[a.origem],
      Observação: a.observacao,
      Criado: fmtDate(a.criadoEm),
    }));
    if (pdf)
      return baixarPdfLista(
        "Ajustes de estoque",
        linhas,
        `ajustes-${aba}`,
        `Aba: ${ABAS.find((t) => t.status === aba)?.label ?? aba}`,
      );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "Ajustes");
    XLSX.writeFile(wb, `ajustes-${aba}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <AppShell
      title="🛠️ Ajustes de Estoque"
      actions={
        <>
          {lista.length > 0 && (
            <>
              <button className="btn-secondary" onClick={() => exportar()}>
                <Download className="h-4 w-4" /> Excel desta aba
              </button>
              <button className="btn-secondary" onClick={() => exportar(true)}>
                <Download className="h-4 w-4" /> PDF
              </button>
            </>
          )}
          <button className="btn-primary" onClick={() => setNovo((v) => !v)}>
            <Plus className="h-4 w-4" /> Ajuste manual
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted-foreground">
        Nenhuma correção é feita sem motivo e aprovação. Depois de corrigir no Chronos, marque como{" "}
        <b>lançado</b>.
      </p>

      {novo && <NovoAjuste onDone={() => setNovo(false)} />}

      <div className="mb-4 flex flex-wrap gap-2">
        {ABAS.map((t) => (
          <button
            key={t.status}
            onClick={() => setAba(t.status)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${aba === t.status ? "bg-vinho text-white" : "border bg-card hover:bg-muted"}`}
          >
            {t.label} <span className="ml-1 font-mono">{cont(t.status)}</span>
          </button>
        ))}
      </div>

      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="th">Produto</th>
              <th className="th text-right">Sistema</th>
              <th className="th text-right">Físico</th>
              <th className="th text-right">Diferença</th>
              <th className="th">Origem</th>
              <th className="th">Motivo</th>
              <th className="th">Ação</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <tr>
                <td colSpan={7} className="td py-10 text-center text-muted-foreground">
                  Nada nesta aba. ✅
                </td>
              </tr>
            )}
            {lista.map((a) => (
              <Linha
                key={a.id}
                a={a}
                aberto={aberto === a.id}
                onToggle={() => setAberto(aberto === a.id ? null : a.id)}
              />
            ))}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}

function Linha({ a, aberto, onToggle }: { a: Ajuste; aberto: boolean; onToggle: () => void }) {
  const [motivo, setMotivo] = useState<MotivoAjuste | "">(a.motivo ?? "");
  const [obs, setObs] = useState("");

  const aprovar = () => {
    if (!motivo) return alert("Escolha o motivo antes de aprovar.");
    if (motivo === "Outro" && !obs.trim() && !a.observacao)
      return alert("Para o motivo 'Outro', descreva na observação.");
    moverAjuste(a.id, "aprovado", { motivo, observacao: obs.trim() || undefined });
  };

  return (
    <>
      <tr className="border-t align-top">
        <td className="td">
          <button onClick={onToggle} className="text-left">
            <div className="font-medium">{a.nome}</div>
            <div className="font-mono text-xs text-muted-foreground">
              {a.codigo} · {fmtDate(a.criadoEm)} · {aberto ? "▲ ocultar histórico" : "▼ histórico"}
            </div>
          </button>
        </td>
        <td className="td text-right font-mono">{fmt(a.sistema, 2)}</td>
        <td className="td text-right font-mono">{fmt(a.fisico, 2)}</td>
        <td
          className={`td text-right font-mono font-bold ${a.diferenca < 0 ? "text-critical" : "text-warning"}`}
        >
          {a.diferenca > 0 ? "+" : ""}
          {fmt(a.diferenca, 2)} <span className="text-xs font-normal">{a.unidade}</span>
        </td>
        <td className="td text-xs">{origemLabel[a.origem]}</td>
        <td className="td">
          {a.status === "pendente" ? (
            <div className="space-y-1">
              <select
                className="input w-44 py-1"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value as MotivoAjuste)}
              >
                <option value="">Escolha…</option>
                {MOTIVOS_AJUSTE.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <input
                className="input w-44 py-1 text-xs"
                placeholder="Observação"
                value={obs}
                onChange={(e) => setObs(e.target.value)}
              />
            </div>
          ) : (
            <div className="text-xs">
              <b>{a.motivo ?? "—"}</b>
              {a.observacao && <div className="text-muted-foreground">{a.observacao}</div>}
            </div>
          )}
        </td>
        <td className="td">
          <div className="flex flex-col gap-1">
            {a.status === "pendente" && (
              <>
                <button className="btn-primary py-1 text-xs" onClick={aprovar}>
                  Aprovar
                </button>
                <button
                  className="btn-secondary py-1 text-xs"
                  onClick={() => {
                    const m = prompt(
                      "Por que rejeitar? (ex.: erro de contagem, recontado e está correto)",
                    );
                    if (m) moverAjuste(a.id, "rejeitado", { observacao: m });
                  }}
                >
                  Rejeitar
                </button>
              </>
            )}
            {a.status === "aprovado" && (
              <>
                <button
                  className="btn-primary py-1 text-xs"
                  onClick={() =>
                    confirm("Confirma que este ajuste JÁ FOI corrigido no Chronos?") &&
                    moverAjuste(a.id, "lancado")
                  }
                >
                  Marcar lançado no Chronos
                </button>
                <button
                  className="btn-secondary py-1 text-xs"
                  onClick={() => moverAjuste(a.id, "pendente")}
                >
                  Voltar p/ pendente
                </button>
              </>
            )}
            {a.status === "rejeitado" && (
              <button
                className="btn-secondary py-1 text-xs"
                onClick={() => moverAjuste(a.id, "pendente")}
              >
                Reabrir
              </button>
            )}
          </div>
        </td>
      </tr>
      {aberto && (
        <tr className="bg-muted/50">
          <td colSpan={7} className="px-6 py-3">
            <ol className="space-y-1 text-xs">
              {a.historico.map((h, i) => (
                <li key={i}>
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

/** Formulário de ajuste avulso (sem conferência). */
function NovoAjuste({ onDone }: { onDone: () => void }) {
  const [codigo, setCodigo] = useState("");
  const [fisico, setFisico] = useState("");
  const [motivo, setMotivo] = useState<MotivoAjuste | "">("");
  const [obs, setObs] = useState("");
  // Produto que não existe: abre o cadastro manual em vez de só avisar.
  const [cadastro, setCadastro] = useState<string | null>(null);
  const p = acharProduto(codigo);
  // Foco na bancada (mesmo padrão da Conferência): depois de resolver o
  // produto, o cursor vai direto para a quantidade física.
  const refFisico = useRef<HTMLInputElement>(null);
  const focarFisico = () =>
    setTimeout(() => {
      refFisico.current?.focus();
      refFisico.current?.select();
    }, 50);
  // "150*" + bipe: preenche código e quantidade física (convertida para a unidade do sistema)
  const multiplicar = (focar = false) => {
    const r = lerComMultiplicador(codigo);
    if (!r) return;
    if (r.erro !== null) {
      // Código não existe: oferece o cadastro manual em vez de só avisar.
      if (r.erro.includes("não encontrado")) return setCadastro(codigo);
      return alert(r.erro);
    }
    setCodigo(r.produto.codigo);
    setFisico(String(r.qtdSistema).replace(".", ","));
    if (focar) focarFisico();
  };
  const salvar = () => {
    const n = Number(fisico.replace(",", "."));
    if (!p) return setCadastro(codigo); // produto não existe: cadastra na hora
    if (fisico.trim() === "" || !Number.isFinite(n) || n < 0)
      return alert("Informe a quantidade física correta.");
    if (!motivo) return alert("Escolha o motivo.");
    criarAjusteManual(p, n, motivo, obs);
    onDone();
  };
  return (
    <>
      <section className="card mb-6 grid gap-3 p-5 md:grid-cols-5">
      <label className="text-sm">
        <span className="text-muted-foreground">Código</span>
        <CampoProduto
          className="input mt-1 w-full font-mono"
          value={codigo}
          onChange={setCodigo}
          onEscolher={() => focarFisico()}
          onCadastrarNovo={(t) => setCadastro(t)}
          onBlur={() => multiplicar()}
          onKeyDown={(e) => e.key === "Enter" && multiplicar(true)}
          placeholder="código, nome ou 150* + bipe"
          autoFocus
        />
      </label>
      <div className="text-sm">
        <span className="text-muted-foreground">Produto / sistema</span>
        <div className="mt-2 text-sm">
          {p ? (
            <>
              {p.nome} ·{" "}
              <b className="font-mono">
                {fmt(p.saldo, 2)} {p.unidade}
              </b>
            </>
          ) : (
            "—"
          )}
        </div>
      </div>
      <label className="text-sm">
        <span className="text-muted-foreground">Quantidade física</span>
        <input
          ref={refFisico}
          className="input mt-1 w-full font-mono"
          value={fisico}
          onChange={(e) => setFisico(e.target.value)}
        />
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Motivo</span>
        <select
          className="input mt-1 w-full"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value as MotivoAjuste)}
        >
          <option value="">Escolha…</option>
          {MOTIVOS_AJUSTE.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        <span className="text-muted-foreground">Observação</span>
        <input className="input mt-1 w-full" value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      <div className="flex gap-2 md:col-span-5">
        <button className="btn-primary" onClick={salvar}>
          Criar ajuste pendente
        </button>
        <button className="btn-secondary" onClick={onDone}>
          Cancelar
        </button>
      </div>
      </section>
      {cadastro !== null && (
        <FormularioProdutoManual
          termo={cadastro}
          onSalvar={(p) => {
            setCodigo(p.codigo);
            setCadastro(null);
            focarFisico();
          }}
          onCancelar={() => setCadastro(null)}
        />
      )}
    </>
  );
}
