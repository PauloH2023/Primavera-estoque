import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, RefreshCw } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { autoMap, FIELDS, parseFile, validate, type Field, type Parsed } from "@/lib/importer";
import { confrontar, lerPdfChronos, tipoLabel, type Relatorio } from "@/lib/chronosPdf";
import { buscarEstoqueChronos } from "@/lib/chronosApi";
import { fmt, fmtConsumo, fmtDate, setState, useAppState, type ImportRecord } from "@/lib/store";

export const Route = createFileRoute("/importar")({
  head: () => ({
    meta: [
      { title: "Importar PDF e Excel do Chronos — PRIMAVERA Estoque" },
      {
        name: "description",
        content:
          "Importe os PDFs de Inventário, Curva ABC e Movimentação do Chronos e confronte os três automaticamente.",
      },
      { property: "og:title", content: "Importar relatórios — PRIMAVERA Estoque" },
      { property: "og:description", content: "Confronto automático de relatórios do Chronos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Importar,
});

function Importar() {
  const s = useAppState();
  const input = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [map, setMap] = useState<Record<Field, number> | null>(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<ImportRecord | null>(null);
  const [rels, setRels] = useState<Relatorio[]>([]);
  const [lendo, setLendo] = useState(false);
  const [viaApi, setViaApi] = useState(false); // true quando os dados vieram da API do Chronos

  // Busca o estoque direto da API do Chronos e cai na mesma tela de conferência do Excel
  const sincronizarApi = async () => {
    setErr("");
    setDone(null);
    setRels([]);
    setLendo(true);
    try {
      const r = await buscarEstoqueChronos(s.chronosApi);
      if (!r.parsed.rows.length) throw new Error("A API respondeu, mas sem produtos.");
      setParsed(r.parsed);
      setMap(r.map);
      setViaApi(true);
    } catch (e) {
      setErr(`API do Chronos: ${(e as Error).message}`);
    }
    setLendo(false);
  };

  const v = useMemo(() => (parsed && map ? validate(parsed, map, s) : null), [parsed, map, s]);
  const missing = map ? FIELDS.filter((f) => f.required && map[f.key] < 0) : [];
  const conf = useMemo(() => (rels.length ? confrontar(rels, s) : null), [rels, s]);

  const onFiles = async (list?: FileList | null) => {
    const files = Array.from(list ?? []);
    if (input.current) input.current.value = "";
    if (!files.length) return;
    setErr("");
    setDone(null);
    const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
    const outros = files.filter((f) => !/\.pdf$/i.test(f.name));
    if (pdfs.length) {
      setParsed(null);
      setMap(null);
      setLendo(true);
      const novos: Relatorio[] = [...rels];
      const erros: string[] = [];
      for (const f of pdfs) {
        try {
          const r = await lerPdfChronos(f);
          if (!r.itens.length) throw new Error(`Nenhum produto encontrado em "${f.name}".`);
          const i = novos.findIndex((x) => x.tipo === r.tipo);
          if (i >= 0) novos[i] = r;
          else novos.push(r);
        } catch (e) {
          erros.push((e as Error).message);
        }
      }
      if (outros.length) erros.push("Planilhas Excel devem ser enviadas separadamente dos PDFs.");
      setRels(novos);
      setLendo(false);
      if (erros.length) setErr(erros.join(" "));
      return;
    }
    try {
      setRels([]);
      const p = await parseFile(outros[0]!);
      if (!p.rows.length) throw new Error("O arquivo não possui linhas de dados.");
      setParsed(p);
      setMap(autoMap(p.headers));
      setViaApi(false);
    } catch (e) {
      setErr(`Não foi possível ler o arquivo: ${(e as Error).message}`);
    }
  };

  const consolidar = () => {
    if (!conf) return;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const arquivo = rels.map((r) => r.arquivo).join(" + ");
    let novos = 0,
      atualizados = 0;
    setState((st) => {
      const produtos = { ...st.produtos };
      for (const p of conf.produtos) {
        if (produtos[p.codigo]) atualizados++;
        else novos++;
        produtos[p.codigo] = p;
      }
      const rec: ImportRecord = {
        id,
        arquivo,
        data: now,
        usuario: st.rules.usuario,
        tipo: `Confronto PDF (${rels.map((r) => tipoLabel[r.tipo]).join(", ")})`,
        registros: conf.produtos.length,
        novos,
        atualizados,
        ignorados: conf.divergencias.length,
        erros: [
          ...conf.divergencias.map(
            (d) =>
              `${d.codigo} ${d.nome} — ${d.tipo}: ${fmt(d.a)} × ${fmt(d.b)} (dif ${d.dif > 0 ? "+" : ""}${fmt(d.dif)})`,
          ),
          ...conf.avisos,
        ],
      };
      setDone(rec);
      return {
        ...st,
        produtos,
        fonte: "pdf",
        ultimaAtualizacao: now,
        importacoes: [rec, ...st.importacoes],
        snapshots: [
          {
            importId: id,
            data: now,
            arquivo,
            itens: conf.produtos.map((p) => ({ codigo: p.codigo, saldo: p.saldo })),
          },
          ...st.snapshots,
        ].slice(0, 30),
      };
    });
    setRels([]);
  };

  const confirmar = () => {
    if (!parsed || !v) return;
    if (
      v.invalidRows &&
      !confirm(
        `${v.invalidRows} linha(s) com problema NÃO serão importadas e ficarão registradas no histórico. Continuar?`,
      )
    )
      return;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    let novos = 0,
      atualizados = 0;
    setState((st) => {
      const produtos = { ...st.produtos };
      for (const p of v.validos) {
        if (produtos[p.codigo]) atualizados++;
        else novos++;
        produtos[p.codigo] = p;
      }
      const rec: ImportRecord = {
        id,
        arquivo: parsed.fileName,
        data: now,
        usuario: st.rules.usuario,
        tipo: viaApi ? "API Chronos" : "Estoque atual",
        registros: parsed.rows.length,
        novos,
        atualizados,
        ignorados: v.invalidRows,
        erros: v.issues.map((i) => `Linha ${i.linha}: ${i.problema}`),
      };
      setDone(rec);
      return {
        ...st,
        produtos,
        fonte: viaApi ? "api" : "excel",
        ultimaAtualizacao: now,
        chronosApi: viaApi ? { ...st.chronosApi, ultimoSync: now } : st.chronosApi,
        importacoes: [rec, ...st.importacoes],
        snapshots: [
          {
            importId: id,
            data: now,
            arquivo: parsed.fileName,
            itens: v.validos.map((p) => ({ codigo: p.codigo, saldo: p.saldo })),
          },
          ...st.snapshots,
        ].slice(0, 30),
      };
    });
    setParsed(null);
    setMap(null);
  };

  return (
    <AppShell title="📥 Importar Dados do Chronos">
      <input
        ref={input}
        type="file"
        multiple
        accept=".pdf,.xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => onFiles(e.target.files)}
      />

      <ol className="mb-6 flex flex-wrap gap-2 text-xs">
        {["Arquivos recebidos", "Leitura", "Confronto", "Importação", "Dashboard atualizado"].map(
          (t, i) => {
            const step = done ? 5 : parsed || rels.length ? 3 : 0;
            return (
              <li
                key={t}
                className={`rounded-full px-3 py-1 ${i < step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
              >
                {i + 1}. {t}
              </li>
            );
          },
        )}
      </ol>

      {err && <div className="mb-4 rounded bg-critical-soft p-3 text-sm text-critical">{err}</div>}

      {done && (
        <div className="mb-6 rounded-lg border bg-ok-soft p-5">
          <h2 className="font-semibold text-ok">✅ IMPORTAÇÃO CONCLUÍDA</h2>
          <p className="mt-2 text-sm">
            {fmt(done.registros)} produtos processados · {fmt(done.atualizados)} atualizados ·{" "}
            {fmt(done.novos)} novos · {fmt(done.ignorados)}{" "}
            {done.tipo.startsWith("Confronto")
              ? "divergências registradas"
              : "com inconsistências (não importadas)"}
          </p>
          <p className="text-sm">Dashboard atualizado em {fmtDate(done.data)}</p>
          <Link to="/" className="btn-primary mt-3">
            Ver Dashboard
          </Link>
        </div>
      )}

      {!parsed && s.chronosApi.ativo && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-secondary p-4">
          <div>
            <div className="font-semibold">🔌 API do Chronos ativada</div>
            <div className="text-xs text-muted-foreground">
              Última sincronização: {fmtDate(s.chronosApi.ultimoSync)}
            </div>
          </div>
          <button className="btn-primary" disabled={lendo} onClick={sincronizarApi}>
            {lendo ? (
              "Buscando…"
            ) : (
              <>
                <RefreshCw className="h-4 w-4" /> Sincronizar agora
              </>
            )}
          </button>
        </div>
      )}

      {!parsed && (
        <button
          disabled={lendo}
          onClick={() => input.current?.click()}
          className="w-full rounded-lg border-2 border-dashed bg-card p-10 text-center transition hover:border-primary"
        >
          <div className="text-4xl">{lendo ? "⏳" : "📥"}</div>
          <div className="mt-2 text-lg font-semibold">
            {lendo
              ? "LENDO PDFs..."
              : rels.length
                ? "ADICIONAR OU TROCAR RELATÓRIO"
                : "IMPORTAR PDF OU EXCEL"}
          </div>
          <div className="text-sm text-muted-foreground">
            PDFs do Chronos: Inventário do Estoque, Curva ABC e Movimentação por Produto (pode
            selecionar os 3 juntos) · ou uma planilha .xlsx/.xls/.csv
          </div>
        </button>
      )}

      {conf && !parsed && (
        <div className="mt-6 space-y-6">
          <section className="grid gap-3 md:grid-cols-3">
            {(["inventario", "abc", "movimentacao"] as const).map((t) => {
              const r = rels.find((x) => x.tipo === t);
              return (
                <div key={t} className={`rounded-lg border p-4 ${r ? "bg-ok-soft" : "bg-card"}`}>
                  <div className="text-sm font-semibold">
                    {r ? "✅" : "⬜"} {tipoLabel[t]}
                  </div>
                  {r ? (
                    <div className="mt-1 text-xs">
                      {r.arquivo}
                      <br />
                      {fmt(r.itens.length)} produtos{"periodo" in r ? ` · ${r.periodo}` : ""}
                    </div>
                  ) : (
                    <div className="mt-1 text-xs text-muted-foreground">Não enviado</div>
                  )}
                </div>
              );
            })}
          </section>

          {conf.avisos.length > 0 && (
            <ul className="rounded bg-warning-soft p-3 text-sm text-warning">
              {conf.avisos.map((a, i) => (
                <li key={i}>⚠️ {a}</li>
              ))}
            </ul>
          )}

          <section className="rounded-lg border bg-card">
            <h3 className="border-b px-4 py-2 font-semibold">
              🔎 Divergências encontradas ({conf.divergencias.length})
            </h3>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted text-left">
                  <tr>
                    <th className="px-3 py-2">Código</th>
                    <th className="px-3 py-2">Produto</th>
                    <th className="px-3 py-2">Confronto</th>
                    <th className="px-3 py-2 text-right">Valor 1</th>
                    <th className="px-3 py-2 text-right">Valor 2</th>
                    <th className="px-3 py-2 text-right">Diferença</th>
                  </tr>
                </thead>
                <tbody>
                  {conf.divergencias.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-ok">
                        ✅ Nenhuma divergência entre os relatórios.
                      </td>
                    </tr>
                  )}
                  {conf.divergencias.map((d, i) => (
                    <tr key={i} className="border-t">
                      <td className="px-3 py-1.5 font-mono">{d.codigo}</td>
                      <td className="px-3 py-1.5">{d.nome}</td>
                      <td className="px-3 py-1.5">{d.tipo}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{fmt(d.a)}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{fmt(d.b)}</td>
                      <td
                        className={`px-3 py-1.5 text-right font-mono font-semibold ${d.dif < 0 ? "text-critical" : "text-warning"}`}
                      >
                        {d.dif > 0 ? "+" : ""}
                        {fmt(d.dif)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-lg border bg-card">
            <h3 className="border-b px-4 py-2 font-semibold">
              📦 Prévia do que será lançado ({fmt(conf.produtos.length)} produtos)
            </h3>
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted text-left">
                  <tr>
                    <th className="px-3 py-2">Código</th>
                    <th className="px-3 py-2">Produto</th>
                    <th className="px-3 py-2">Grupo</th>
                    <th className="px-3 py-2 text-right">Saldo</th>
                    <th className="px-3 py-2 text-right">Consumo/dia</th>
                    <th className="px-3 py-2 text-center">Curva</th>
                  </tr>
                </thead>
                <tbody>
                  {conf.produtos.slice(0, 300).map((p) => (
                    <tr key={p.codigo} className="border-t">
                      <td className="px-3 py-1.5 font-mono">{p.codigo}</td>
                      <td className="px-3 py-1.5">{p.nome}</td>
                      <td className="px-3 py-1.5">{p.categoria}</td>
                      <td
                        className={`px-3 py-1.5 text-right font-mono ${p.saldo < 0 ? "text-critical" : ""}`}
                      >
                        {fmt(p.saldo)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono">{fmtConsumo(p.consumo)}</td>
                      <td className="px-3 py-1.5 text-center">{p.curva ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex flex-wrap gap-3">
            <button className="btn-primary" disabled={!conf.produtos.length} onClick={consolidar}>
              <Check className="h-4 w-4" /> Consolidar e atualizar painel
            </button>
            <button className="btn-secondary" onClick={() => setRels([])}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {parsed && map && v && (
        <div className="space-y-6">
          <section className="rounded-lg border bg-card p-5">
            <h2 className="font-semibold">🔎 Conferência do arquivo</h2>
            <p className="mt-1 text-sm">
              Arquivo: <b>{parsed.fileName}</b> · {fmt(parsed.rows.length)} linhas encontradas
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {FIELDS.map((f) => (
                <label key={f.key} className="text-sm">
                  <span className="text-muted-foreground">
                    {f.label}
                    {f.required && " *"}
                  </span>
                  <select
                    className={`input mt-1 w-full ${f.required && map[f.key] < 0 ? "border-critical" : ""}`}
                    value={map[f.key]}
                    onChange={(e) => setMap({ ...map, [f.key]: Number(e.target.value) })}
                  >
                    <option value={-1}>— não usar —</option>
                    {parsed.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-lg border bg-card">
            <h3 className="border-b px-4 py-2 text-sm font-semibold">
              Prévia das primeiras linhas
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted">
                  <tr>
                    {FIELDS.filter((f) => map[f.key] >= 0).map((f) => (
                      <th key={f.key} className="px-3 py-2 text-left">
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {parsed.rows.slice(0, 8).map((r, i) => (
                    <tr key={i} className="border-t">
                      {FIELDS.filter((f) => map[f.key] >= 0).map((f) => (
                        <td key={f.key} className="px-3 py-1.5 font-mono">
                          {String(r[map[f.key]] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section
            className={`rounded-lg border p-5 ${v.issues.length || missing.length ? "bg-warning-soft" : "bg-ok-soft"}`}
          >
            {missing.length > 0 ? (
              <p className="font-semibold text-critical">
                Selecione a coluna para: {missing.map((m) => m.label).join(", ")}
              </p>
            ) : v.issues.length === 0 ? (
              <p className="font-semibold text-ok">
                ✅ Nenhum problema encontrado. {fmt(v.validos.length)} produtos prontos para
                importar.
              </p>
            ) : (
              <>
                <p className="font-semibold text-warning">
                  ⚠️ PROBLEMAS ENCONTRADOS — {v.invalidRows} linha(s) com erro,{" "}
                  {fmt(v.validos.length)} válidas
                </p>
                <ul className="mt-2 max-h-60 overflow-y-auto font-mono text-xs">
                  {v.issues.slice(0, 300).map((i, k) => (
                    <li key={k}>
                      Linha {i.linha}: {i.problema}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {v.avisos.length > 0 && (
              <ul className="mt-3 text-xs text-warning">
                {v.avisos.slice(0, 50).map((i, k) => (
                  <li key={k}>
                    ⚠️ {i.linha ? `Linha ${i.linha}: ` : ""}
                    {i.problema}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="flex flex-wrap gap-3">
            <button
              className="btn-primary"
              disabled={missing.length > 0 || v.validos.length === 0}
              onClick={confirmar}
            >
              <Check className="h-4 w-4" />{" "}
              {v.invalidRows ? "Ignorar linhas inválidas e importar" : "Confirmar importação"}
            </button>
            <button
              className="btn-secondary"
              onClick={() => {
                setParsed(null);
                setMap(null);
              }}
            >
              Cancelar — corrigir no Excel
            </button>
          </div>
        </div>
      )}

      <section className="mt-10 rounded-lg border bg-card">
        <h2 className="border-b px-4 py-3 font-semibold">📚 Histórico de importações</h2>
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Arquivo</th>
              <th className="px-3 py-2">Tipo</th>
              <th className="px-3 py-2">Data</th>
              <th className="px-3 py-2">Usuário</th>
              <th className="px-3 py-2 text-right">Registros</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {s.importacoes.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  Nenhuma importação ainda.
                </td>
              </tr>
            )}
            {s.importacoes.map((r) => (
              <tr key={r.id} className="border-t align-top">
                <td className="px-3 py-2">{r.arquivo}</td>
                <td className="px-3 py-2">{r.tipo}</td>
                <td className="px-3 py-2 font-mono text-xs">{fmtDate(r.data)}</td>
                <td className="px-3 py-2">{r.usuario}</td>
                <td className="px-3 py-2 text-right font-mono">{fmt(r.registros)}</td>
                <td className="px-3 py-2">
                  {r.ignorados ? (
                    <details>
                      <summary className="cursor-pointer text-warning">
                        ⚠️ {r.ignorados} linha(s) com erro
                      </summary>
                      <ul className="mt-1 font-mono text-xs">
                        {r.erros.slice(0, 100).map((e, i) => (
                          <li key={i}>{e}</li>
                        ))}
                      </ul>
                    </details>
                  ) : (
                    <span className="text-ok">✅ Importado</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}
