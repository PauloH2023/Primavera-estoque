/**
 * ============================================================================
 * Tela: Produção → Estoque (recepção de pallets da fábrica)
 * ----------------------------------------------------------------------------
 * Fluxo de cada pallet (quadro em 4 colunas):
 *   ⏳ AGUARDANDO → 📦 RECEBIDO → ✅ CONFERIDO → 🧾 LANÇADO NO CHRONOS
 *
 * - Na passagem para CONFERIDO é preciso informar a quantidade contada.
 *   Se for diferente da quantidade informada pela produção, o app cria um
 *   ajuste pendente automaticamente.
 * - "Lançado" significa que a entrada já foi feita no Chronos.
 * ============================================================================
 */
import { FichaRecebimentoPainel } from "@/components/FichaRecebimento";
import { Plus } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell, EmptyData } from "@/components/AppShell";
import {
  acharProduto,
  lerComMultiplicador,
  avancarPallet,
  criarPallet,
  excluirPallet,
  proximoStatus,
  statusPalletLabel,
} from "@/lib/operacao";
import { fmt, fmtDate, useAppState, type Pallet, type StatusPallet } from "@/lib/store";

export const Route = createFileRoute("/producao")({
  head: () => ({
    meta: [
      { title: "Produção → Estoque — Primavera Estoque" },
      { name: "description", content: "Recepção e conferência de pallets vindos da fábrica." },
    ],
  }),
  component: Producao,
});

const COLUNAS: StatusPallet[] = ["aguardando", "recebido", "conferido", "lancado"];
const corColuna: Record<StatusPallet, string> = {
  aguardando: "border-t-warning",
  recebido: "border-t-monitor",
  conferido: "border-t-ok",
  lancado: "border-t-vinho",
};

function Producao() {
  const s = useAppState();
  const [form, setForm] = useState({
    etiqueta: "",
    codigo: "",
    quantidade: "",
    lote: "",
    turno: "",
  });
  const [msg, setMsg] = useState("");
  const [verLancados, setVerLancados] = useState(false);
  const prod = acharProduto(form.codigo);
  // "150*" + bipe: preenche código e quantidade (já convertida para a unidade do sistema)
  const multiplicar = () => {
    const r = lerComMultiplicador(form.codigo);
    if (!r) return;
    if (r.erro !== null) return setMsg(r.erro);
    setMsg("");
    setForm({
      ...form,
      codigo: r.produto.codigo,
      quantidade: String(r.qtdSistema).replace(".", ","),
    });
  };

  if (!Object.keys(s.produtos).length)
    return (
      <AppShell title="🏭 Produção → Estoque">
        <EmptyData />
      </AppShell>
    );

  const salvar = () => {
    const q = Number(form.quantidade.replace(",", "."));
    if (!prod) return setMsg("Produto não encontrado. Confira o código.");
    if (!Number.isFinite(q) || q <= 0) return setMsg("Informe a quantidade do pallet.");
    criarPallet({
      etiqueta: form.etiqueta,
      produto: prod,
      quantidade: q,
      lote: form.lote,
      turno: form.turno,
    });
    setForm({ etiqueta: "", codigo: "", quantidade: "", lote: form.lote, turno: form.turno }); // mantém lote/turno para o próximo
    setMsg("");
  };

  // Mostra só os lançados das últimas 24 h (para a coluna não crescer sem fim)
  const visiveis = s.pallets.filter(
    (p) =>
      p.status !== "lancado" ||
      verLancados ||
      Date.now() - new Date(p.historico.at(-1)!.data).getTime() < 864e5,
  );

  return (
    <AppShell title="🏭 Produção → Estoque">
      <FichaRecebimentoPainel />
      {/* Pallets do modelo antigo (um por vez): só aparecem se ainda houver algum registrado */}
      {s.pallets.length > 0 && (
        <>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-muted-foreground">
              Pallets registrados no modelo antigo (antes da ficha)
            </h2>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={verLancados}
                onChange={(e) => setVerLancados(e.target.checked)}
              />{" "}
              Mostrar todos os lançados
            </label>
          </div>

          <div className="grid gap-4 lg:grid-cols-4">
            {COLUNAS.map((st) => {
              const lista = visiveis.filter((p) => p.status === st);
              return (
                <section key={st} className={`card border-t-4 ${corColuna[st]}`}>
                  <div className="card-head">
                    <h2 className="text-sm font-bold">{statusPalletLabel[st]}</h2>
                    <span className="font-mono text-sm">{lista.length}</span>
                  </div>
                  <div className="space-y-3 p-3">
                    {lista.length === 0 && (
                      <p className="py-4 text-center text-xs text-muted-foreground">Vazio</p>
                    )}
                    {lista.map((p) => (
                      <CartaoPallet key={p.id} p={p} />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
    </AppShell>
  );
}

function CartaoPallet({ p }: { p: Pallet }) {
  const [contada, setContada] = useState("");
  const [hist, setHist] = useState(false);
  const prox = proximoStatus[p.status];

  const avancar = () => {
    if (prox === "conferido") {
      const n = Number(contada.replace(",", "."));
      if (contada.trim() === "" || !Number.isFinite(n) || n < 0)
        return alert("Informe a quantidade contada no recebimento.");
      if (
        n !== p.quantidade &&
        !confirm(
          `Contado ${n} e produção informou ${p.quantidade}. Será criado um ajuste pendente. Confirmar?`,
        )
      )
        return;
      avancarPallet(p.id, "", n);
    } else if (prox === "lancado") {
      if (confirm("Confirma que a entrada deste pallet JÁ FOI lançada no Chronos?"))
        avancarPallet(p.id);
    } else avancarPallet(p.id);
  };

  return (
    <div className="rounded-lg border bg-background p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-xs font-bold">{p.etiqueta}</span>
        {p.status === "aguardando" && (
          <button
            className="text-xs text-muted-foreground hover:text-critical"
            onClick={() => confirm("Excluir este pallet?") && excluirPallet(p.id)}
          >
            excluir
          </button>
        )}
      </div>
      <div className="mt-1 font-medium leading-tight">{p.nome}</div>
      <div className="font-mono text-xs text-muted-foreground">
        {p.codigo}
        {p.lote && ` · lote ${p.lote}`}
        {p.turno && ` · ${p.turno}`}
      </div>
      <div className="mt-2 font-mono">
        {fmt(p.quantidade, 2)} {p.unidade}
        {p.conferida != null && p.conferida !== p.quantidade && (
          <span className="ml-2 text-critical">contado {fmt(p.conferida, 2)}</span>
        )}
      </div>
      {prox === "conferido" && (
        <input
          className="input mt-2 w-full py-1 font-mono"
          placeholder="Qtd. contada"
          value={contada}
          onChange={(e) => setContada(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && avancar()}
        />
      )}
      {prox && (
        <button className="btn-primary mt-2 w-full justify-center py-1 text-xs" onClick={avancar}>
          → {statusPalletLabel[prox]}
        </button>
      )}
      <button className="mt-2 text-[11px] text-muted-foreground" onClick={() => setHist(!hist)}>
        {hist ? "▲" : "▼"} histórico
      </button>
      {hist && (
        <ol className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
          {p.historico.map((h, i) => (
            <li key={i}>
              {fmtDate(h.data)} · {h.usuario} · {statusPalletLabel[h.status]}
              {h.obs && ` · ${h.obs}`}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
