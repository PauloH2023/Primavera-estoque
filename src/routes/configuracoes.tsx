/**
 * ============================================================================
 * Tela: Configurações
 *   - Regras de cobertura, score e prioridade (motor de regras)
 *   - Integração direta com a API do Chronos (opcional, só leitura)
 *   - Backup: baixar / restaurar todos os dados deste computador
 * ============================================================================
 */
import { Download, FileText, KeyRound, PlugZap, Upload, Zap } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { configCronos, gerarToken, testarConexao, tokenValido } from "@/lib/chronosApi";
import { baixarDocumentoIntegracao } from "@/lib/integracaoDoc";
import { definirConfig, useAnaliseDados } from "@/lib/analise/dados";
import { configPadrao } from "@/lib/analise/motor";
import {
  defaultRules,
  exportBackup,
  fmtDate,
  importBackup,
  resetAll,
  setState,
  useAppState,
  type ChronosApiConfig,
  type Rules,
} from "@/lib/store";

export const Route = createFileRoute("/configuracoes")({
  head: () => ({
    meta: [
      { title: "Regras de estoque — PRIMAVERA Estoque" },
      { name: "description", content: "Configure cobertura, score de risco e prioridades." },
      { property: "og:title", content: "Regras de estoque — PRIMAVERA Estoque" },
      { property: "og:description", content: "Motor de regras configurável." },
    ],
  }),
  component: Config,
});

function NumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="text-muted-foreground">{label}</span>
      <input
        type="number"
        className="input mt-1 w-full font-mono"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Config() {
  const { rules } = useAppState();
  const up = <K extends keyof Rules>(k: K, v: Rules[K]) =>
    setState((s) => ({ ...s, rules: { ...s.rules, [k]: v } }));
  return (
    <AppShell title="⚙️ Configurações → Regras de Estoque">
      <div className="grid max-w-4xl gap-6 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Dias de cobertura (até)</h2>
          <div className="grid grid-cols-3 gap-3">
            <NumField
              label="🔴 Crítico"
              value={rules.cobertura.critico}
              onChange={(n) => up("cobertura", { ...rules.cobertura, critico: n })}
            />
            <NumField
              label="🟠 Atenção"
              value={rules.cobertura.atencao}
              onChange={(n) => up("cobertura", { ...rules.cobertura, atencao: n })}
            />
            <NumField
              label="🟡 Monitorar"
              value={rules.cobertura.monitorar}
              onChange={(n) => up("cobertura", { ...rules.cobertura, monitorar: n })}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Acima de {rules.cobertura.monitorar} dias = 🟢 normal.
          </p>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Score de risco (pontos)</h2>
          <div className="grid grid-cols-2 gap-3">
            <NumField
              label="Estoque negativo"
              value={rules.score.negativo}
              onChange={(n) => up("score", { ...rules.score, negativo: n })}
            />
            <NumField
              label="Estoque zerado"
              value={rules.score.zerado}
              onChange={(n) => up("score", { ...rules.score, zerado: n })}
            />
            <NumField
              label="Cobertura baixa"
              value={rules.score.coberturaBaixa}
              onChange={(n) => up("score", { ...rules.score, coberturaBaixa: n })}
            />
            <NumField
              label="Abaixo do mínimo"
              value={rules.score.abaixoMinimo}
              onChange={(n) => up("score", { ...rules.score, abaixoMinimo: n })}
            />
          </div>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Prioridade (score mínimo)</h2>
          <div className="grid grid-cols-3 gap-3">
            <NumField
              label="🔴 Prioridade 1"
              value={rules.prioridade.p1}
              onChange={(n) => up("prioridade", { ...rules.prioridade, p1: n })}
            />
            <NumField
              label="🟠 Prioridade 2"
              value={rules.prioridade.p2}
              onChange={(n) => up("prioridade", { ...rules.prioridade, p2: n })}
            />
            <NumField
              label="🟡 Prioridade 3"
              value={rules.prioridade.p3}
              onChange={(n) => up("prioridade", { ...rules.prioridade, p3: n })}
            />
          </div>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Geral</h2>
          <div className="space-y-3">
            <NumField
              label="Avisar dados desatualizados após (horas)"
              value={rules.horasDesatualizado}
              onChange={(n) => up("horasDesatualizado", n)}
            />
            <label className="block text-sm">
              <span className="text-muted-foreground">
                Nome do usuário (registrado nas importações)
              </span>
              <input
                className="input mt-1 w-full"
                value={rules.usuario}
                onChange={(e) => up("usuario", e.target.value)}
              />
            </label>
          </div>
        </section>
        <CriteriosAnalise />
        <Descontinuados />
        <IntegracaoChronos />
        <Backup />
        <div className="flex gap-3 md:col-span-2">
          <button
            className="btn-secondary"
            onClick={() =>
              setState((s) => ({ ...s, rules: { ...defaultRules, usuario: s.rules.usuario } }))
            }
          >
            Restaurar regras padrão
          </button>
          <button
            className="btn-danger"
            onClick={() =>
              confirm(
                "Apagar TODOS os dados deste computador, incluindo histórico de importações? Esta ação é administrativa e não pode ser desfeita.",
              ) && resetAll()
            }
          >
            Apagar todos os dados
          </button>
        </div>
      </div>
    </AppShell>
  );
}

/* ---------- Integração direta com a API do Chronos ---------- */
function IntegracaoChronos() {
  const { chronosApi: c } = useAppState();
  const [teste, setTeste] = useState<string>("");
  const [testando, setTestando] = useState(false);
  const up = (parcial: Partial<ChronosApiConfig>) =>
    setState((s) => ({ ...s, chronosApi: { ...s.chronosApi, ...parcial } }));
  const upAuth = (parcial: Partial<ChronosApiConfig["auth"]>) =>
    setState((s) => ({
      ...s,
      chronosApi: { ...s.chronosApi, auth: { ...s.chronosApi.auth, ...parcial } },
    }));
  const [msgToken, setMsgToken] = useState("");
  const renovar = async () => {
    setMsgToken("Gerando token…");
    try {
      const a = await gerarToken(c);
      setMsgToken(`✅ Token gerado. Vale até ${new Date(a.expiraEm!).toLocaleString("pt-BR")}.`);
    } catch (e) {
      setMsgToken(`❌ ${(e as Error).message}`);
    }
  };
  const a = c.auth;
  const restante = a.expiraEm ? new Date(a.expiraEm).getTime() - Date.now() : 0;
  const upCampo = (k: keyof ChronosApiConfig["campos"], v: string) =>
    setState((s) => ({
      ...s,
      chronosApi: { ...s.chronosApi, campos: { ...s.chronosApi.campos, [k]: v } },
    }));

  const testar = async () => {
    setTestando(true);
    setTeste("");
    try {
      const r = await testarConexao(c);
      setTeste(
        `✅ Conectado: ${r.total} itens recebidos.\nPrimeiro item: ${JSON.stringify(r.exemplo, null, 2)}`,
      );
    } catch (e) {
      setTeste(`❌ ${(e as Error).message}`);
    }
    setTestando(false);
  };

  // (função comum, não componente, para o campo não perder o foco ao digitar)
  const Campo = ({ k, label }: { k: keyof ChronosApiConfig["campos"]; label: string }) => (
    <label key={k} className="block text-xs">
      <span className="text-muted-foreground">{label}</span>
      <input
        className="input mt-1 w-full py-1 font-mono text-xs"
        value={c.campos[k]}
        onChange={(e) => upCampo(k, e.target.value)}
      />
    </label>
  );

  return (
    <section className="card p-5 md:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">🔌 Integração direta com o Chronos (API)</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Somente leitura. Peça à TI / fornecedor do Chronos: endereço da API, rota do estoque,
            chave de acesso e nomes dos campos. Sem isso, continue usando PDF ou Excel.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={c.ativo}
            onChange={(e) => up({ ativo: e.target.checked })}
          />{" "}
          Ativar
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
        <button
          className="btn-primary"
          onClick={() => {
            if (
              !c.baseUrl ||
              confirm("Trocar a configuração atual pela configuração oficial do Cronos?")
            )
              setState((s) => ({ ...s, chronosApi: configCronos(s.chronosApi) }));
          }}
        >
          <Zap className="h-4 w-4" /> Usar configuração do Cronos
        </button>
        <span className="text-muted-foreground">
          Preenche endereço, login (client_id e secret_id, token de 4 h) e produtos página por
          página. Depois é só digitar o <b>client_id</b> e o <b>secret</b> abaixo — eles ficam
          guardados só neste computador.
        </span>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <label className="block text-sm md:col-span-2">
          <span className="text-muted-foreground">Endereço da API</span>
          <input
            className="input mt-1 w-full font-mono"
            placeholder="http://servidor-chronos:8080/api"
            value={c.baseUrl}
            onChange={(e) => up({ baseUrl: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted-foreground">Rota do estoque</span>
          <input
            className="input mt-1 w-full font-mono"
            value={c.rotaEstoque}
            onChange={(e) => up({ rotaEstoque: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted-foreground">Rota de produtos (opcional)</span>
          <input
            className="input mt-1 w-full font-mono"
            value={c.rotaProdutos}
            onChange={(e) => up({ rotaProdutos: e.target.value })}
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={c.paginado}
            onChange={(e) => up({ paginado: e.target.checked })}
          />
          Buscar página por página
        </label>
        {c.paginado && (
          <label className="flex items-center gap-2">
            Itens por página
            <input
              type="number"
              min={1}
              max={500}
              className="input w-24 py-1"
              value={c.tamanhoPagina}
              onChange={(e) => up({ tamanhoPagina: Number(e.target.value) || 500 })}
            />
          </label>
        )}
        <label
          className="flex items-center gap-2"
          title="A chamada sai do servidor do app, sem bloqueio do navegador (CORS). Só funciona com o endereço oficial do Cronos."
        >
          <input
            type="checkbox"
            checked={c.intermediario}
            onChange={(e) => up({ intermediario: e.target.checked })}
          />
          Usar intermediário do app (evita bloqueio CORS)
        </label>
      </div>

      {/* ---------- Acesso: token fixo ou login com token que expira ---------- */}
      <div className="mt-4 rounded-lg border p-4">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span className="font-medium">Forma de acesso:</span>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={a.modo === "fixo"}
              onChange={() => upAuth({ modo: "fixo" })}
            />
            Chave fixa (token que não muda)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={a.modo === "login"}
              onChange={() => upAuth({ modo: "login" })}
            />
            Login com token que expira (renova sozinho)
          </label>
        </div>

        {a.modo === "fixo" ? (
          <label className="mt-3 block text-sm">
            <span className="text-muted-foreground">
              Chave de acesso (token) — fica salva só neste computador
            </span>
            <input
              type="password"
              className="input mt-1 w-full font-mono"
              value={c.token}
              onChange={(e) => up({ token: e.target.value })}
            />
          </label>
        ) : (
          <>
            <div className="mt-3 grid gap-3 md:grid-cols-4">
              <label className="block text-sm md:col-span-2">
                <span className="text-muted-foreground">Rota (ou endereço) do login</span>
                <input
                  className="input mt-1 w-full font-mono"
                  placeholder="/auth/token"
                  value={a.urlLogin}
                  onChange={(e) => upAuth({ urlLogin: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                <span className="text-muted-foreground">Usuário / client_id</span>
                <input
                  className="input mt-1 w-full font-mono"
                  value={a.usuario}
                  onChange={(e) => upAuth({ usuario: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                <span className="text-muted-foreground">Senha / secret (só neste PC)</span>
                <input
                  type="password"
                  className="input mt-1 w-full font-mono"
                  value={a.senha}
                  onChange={(e) => upAuth({ senha: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                <span className="text-muted-foreground">Validade do token (horas)</span>
                <input
                  className="input mt-1 w-full font-mono"
                  inputMode="decimal"
                  value={a.validadeHoras}
                  onChange={(e) =>
                    upAuth({ validadeHoras: Number(e.target.value.replace(",", ".")) || 4 })
                  }
                />
              </label>
            </div>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium">
                Detalhes do login (preencher conforme o manual da API do Chronos)
              </summary>
              <div className="mt-3 grid gap-3 md:grid-cols-4">
                <label className="block text-xs">
                  <span className="text-muted-foreground">Envio do login</span>
                  <select
                    className="input mt-1 w-full py-1"
                    value={a.formato}
                    onChange={(e) =>
                      upAuth({ formato: e.target.value as "json" | "form" | "query" })
                    }
                  >
                    <option value="query">No endereço (Cronos: ?client_id=…&secret_id=…)</option>
                    <option value="json">JSON</option>
                    <option value="form">Formulário (x-www-form-urlencoded)</option>
                  </select>
                </label>
                {(
                  [
                    ["campoUsuario", "Nome do campo do usuário"],
                    ["campoSenha", "Nome do campo da senha"],
                    ["extras", 'Campos extras (JSON), ex.: {"grant_type":"password"}'],
                    ["caminhoToken", "Onde vem o token na resposta"],
                    ["caminhoValidade", "Onde vem a validade (segundos ou data)"],
                    ["cabecalho", "Cabeçalho enviado (ex.: Authorization)"],
                    ["prefixo", 'Antes do token (ex.: "Bearer ")'],
                  ] as const
                ).map(([k, rot]) => (
                  <label key={k} className="block text-xs">
                    <span className="text-muted-foreground">{rot}</span>
                    <input
                      className="input mt-1 w-full py-1 font-mono text-xs"
                      value={a[k]}
                      onChange={(e) => upAuth({ [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
            </details>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <span
                className={`rounded px-2 py-0.5 font-medium ${tokenValido(a) ? "bg-ok-soft text-ok" : "bg-warning-soft text-warning"}`}
              >
                {tokenValido(a)
                  ? `🟢 Token válido até ${new Date(a.expiraEm!).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} (faltam ${Math.floor(restante / 36e5)}h ${Math.floor((restante % 36e5) / 6e4)}min)`
                  : a.tokenAtual
                    ? "🟡 Token vencido — será renovado na próxima consulta"
                    : "⚪ Nenhum token gerado ainda"}
              </span>
              <button
                className="btn-secondary py-1 text-sm"
                disabled={!c.baseUrl && !/^https?:/i.test(a.urlLogin)}
                onClick={renovar}
              >
                <KeyRound className="h-4 w-4" /> Gerar token agora
              </button>
              {msgToken && <span className="text-xs">{msgToken}</span>}
            </div>
          </>
        )}
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-medium">
          Nomes dos campos no JSON do Chronos
        </summary>
        <div className="mt-3 grid gap-3 md:grid-cols-4">
          {Campo({ k: "lista", label: "Caminho da lista (vazio = raiz)" })}
          {Campo({ k: "codigo", label: "Código *" })}
          {Campo({ k: "nome", label: "Nome/descrição *" })}
          {Campo({ k: "saldo", label: "Saldo *" })}
          {Campo({ k: "minimo", label: "Estoque mínimo" })}
          {Campo({ k: "unidade", label: "Unidade" })}
          {Campo({ k: "consumo", label: "Consumo médio diário" })}
          {Campo({ k: "categoria", label: "Grupo/categoria" })}
          {Campo({ k: "preco", label: "Preço de venda" })}
        </div>
      </details>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn-secondary" disabled={testando || !c.baseUrl} onClick={testar}>
          {testando ? (
            "Testando…"
          ) : (
            <>
              <PlugZap className="h-4 w-4" /> Testar conexão
            </>
          )}
        </button>
        <button className="btn-secondary" onClick={() => baixarDocumentoIntegracao(c)}>
          <FileText className="h-4 w-4" /> Documento de integração (para o suporte)
        </button>
        <span className="text-xs text-muted-foreground">
          Última sincronização: {fmtDate(c.ultimoSync)}
        </span>
      </div>
      {teste && (
        <pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap rounded bg-muted p-3 text-xs">
          {teste}
        </pre>
      )}
    </section>
  );
}

/* ---------- Backup ---------- */
/** Produtos descontinuados: saem de todas as análises, listas, gráficos e relatórios. */
function Descontinuados() {
  const { descontinuados, produtos } = useAppState();
  const [codigo, setCodigo] = useState("");
  const salvar = (lista: string[]) =>
    setState((s) => ({ ...s, descontinuados: [...new Set(lista)].sort((a, b) => +a - +b) }));
  const incluir = () => {
    const c = codigo.trim();
    if (!c) return;
    const nome = produtos[c]?.nome;
    if (
      confirm(
        `Marcar ${nome ? `${c} — ${nome}` : `o código ${c}`} como DESCONTINUADO?\nEle sai de todas as análises, listas, gráficos e relatórios.`,
      )
    ) {
      salvar([...descontinuados, c]);
      setCodigo("");
    }
  };
  return (
    <section className="card p-6">
      <h2 className="font-semibold">Produtos descontinuados</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Produtos que não fazem mais parte do catálogo. Ficam fora de todas as análises, listas,
        gráficos e relatórios (inclusive da Respostas Tarefas). Para voltar um produto, remova o
        código e atualize o estoque de novo.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {descontinuados.length === 0 && (
          <span className="text-sm text-muted-foreground">Nenhum produto descontinuado.</span>
        )}
        {descontinuados.map((c) => (
          <span key={c} className="pill border bg-muted font-mono">
            {c}
            <button
              className="ml-1 text-muted-foreground hover:text-critical"
              title="Remover da lista"
              onClick={() =>
                confirm(`Tirar o código ${c} da lista de descontinuados?`) &&
                salvar(descontinuados.filter((x) => x !== c))
              }
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          className="input w-40 font-mono"
          placeholder="Código"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && incluir()}
        />
        <button className="btn-secondary" onClick={incluir}>
          Marcar como descontinuado
        </button>
      </div>
    </section>
  );
}

function Backup() {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <section className="card p-5 md:col-span-2">
      <h2 className="font-semibold">💾 Backup dos dados</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Os dados ficam só neste navegador. Baixe um backup toda semana (e antes de formatar o PC ou
        limpar o navegador).
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button className="btn-primary" onClick={exportBackup}>
          <Download className="h-4 w-4" /> Baixar backup (.json)
        </button>
        <button className="btn-secondary" onClick={() => ref.current?.click()}>
          <Upload className="h-4 w-4" /> Restaurar backup
        </button>
        <input
          ref={ref}
          type="file"
          accept=".json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f || !confirm("Restaurar este backup vai SUBSTITUIR os dados atuais. Continuar?"))
              return;
            try {
              await importBackup(f);
              alert("Backup restaurado.");
            } catch (err) {
              alert((err as Error).message);
            }
          }}
        />
      </div>
    </section>
  );
}

/* ---------- Critérios da Análise Diária (Respostas Tarefas) ---------- */
function CriteriosAnalise() {
  const { config: c, historico } = useAnaliseDados();
  const campo = (rotulo: string, valor: number, set: (n: number) => void) => (
    <NumField label={rotulo} value={valor} onChange={(n) => set(Math.max(1, n || 1))} />
  );
  return (
    <section className="card p-5 md:col-span-2">
      <h2 className="font-semibold">📝 Critérios da análise diária (Respostas Tarefas)</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Critérios de análise SUGERIDOS, não são parâmetros oficiais do Cronos. Eles aparecem
        escritos em cada relatório. Valem para todas as análises seguintes.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
        {campo("Cobertura 🔴 até (dias)", c.cobertura.critico, (n) =>
          definirConfig({ ...c, cobertura: { ...c.cobertura, critico: n } }),
        )}
        {campo("Cobertura 🟠 até (dias)", c.cobertura.atencao, (n) =>
          definirConfig({ ...c, cobertura: { ...c.cobertura, atencao: n } }),
        )}
        {campo("Cobertura 🟡 até (dias)", c.cobertura.monitorar, (n) =>
          definirConfig({ ...c, cobertura: { ...c.cobertura, monitorar: n } }),
        )}
        {campo("Horizonte da qtd. necessária (dias)", c.horizonte, (n) =>
          definirConfig({ ...c, horizonte: n }),
        )}
        {campo("Alta movimentação: quantos produtos", c.topAlta, (n) =>
          definirConfig({ ...c, topAlta: n }),
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>
          Grupos fora da análise:{" "}
          {c.gruposExcluidos
            ? c.gruposExcluidos.join(", ") || "nenhum"
            : "padrão (grupos 98 e 99: imobilizados, matéria-prima, embalagens)"}
        </span>
        <span>· Histórico: {historico.length} análise(s) guardada(s)</span>
        <button
          className="btn-secondary py-1 text-xs"
          onClick={() => definirConfig({ ...configPadrao, gruposExcluidos: c.gruposExcluidos })}
        >
          Restaurar critérios padrão
        </button>
      </div>
    </section>
  );
}
