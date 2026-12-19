/**
 * ============================================================================
 * AppShell — moldura de todas as telas (menu lateral + cabeçalho).
 * Visual DARK PREMIUM (escuro é o padrão; claro opcional, lembrado no navegador).
 * Menu em grupos (Gestão, Estoque, Operações, Controle, Avarias & Devoluções,
 * Análises, Administração) só com telas que existem — nada de menu vazio.
 * Para incluir uma tela nova no menu, adicione uma linha em MENU abaixo.
 * ============================================================================
 */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  AlertOctagon,
  Boxes,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Download,
  Factory,
  FilePenLine,
  FileText,
  FileUp,
  FolderCog,
  Gauge,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Menu,
  MinusCircle,
  Moon,
  PackageX,
  PanelLeftClose,
  PanelLeftOpen,
  ScanBarcode,
  Search,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  TrendingDown,
  Undo2,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { InstalarApp } from "./Instalar";
import { Notificacoes } from "./Notificacoes";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ageText,
  analyze,
  fmt,
  fmtDate,
  fonteLabel,
  useAppState,
  type Level,
  levelLabel,
  levelEmoji,
} from "@/lib/store";
import { alternarTema, lerTema, type Tema } from "@/lib/tema";

type Rota =
  | "/"
  | "/tarefas"
  | "/cadastro"
  | "/codigos-barras"
  | "/prioridades"
  | "/registro"
  | "/avarias"
  | "/devolucoes"
  | "/cadastros"
  | "/conferencia"
  | "/ajustes"
  | "/producao"
  | "/inventario"
  | "/estoque"
  | "/negativos"
  | "/zerados"
  | "/minimo"
  | "/cobertura"
  | "/relatorio"
  | "/importar"
  | "/configuracoes";

type ItemMenu = {
  to: Rota;
  label: string;
  icon: LucideIcon;
  badge?: "ajustes" | "pallets" | "inventarios" | "avarias" | "devolucoes";
};

// Menu em grupos. Grupo só aparece quando tem tela com função (nada de menu vazio).
const MENU: { secao: string; itens: ItemMenu[] }[] = [
  {
    secao: "Gestão",
    itens: [
      { to: "/", label: "Visão geral", icon: LayoutDashboard },
      { to: "/prioridades", label: "Central de alertas", icon: AlertOctagon },
      { to: "/registro", label: "Registro do Mês", icon: CalendarDays },
    ],
  },
  {
    secao: "Estoque",
    itens: [
      { to: "/estoque", label: "Consulta de estoque", icon: Boxes },
      { to: "/cadastro", label: "Produtos e mínimos", icon: ListChecks },
      { to: "/codigos-barras", label: "Códigos de barras", icon: ScanBarcode },
      { to: "/negativos", label: "Negativos", icon: MinusCircle },
      { to: "/zerados", label: "Zerados", icon: PackageX },
      { to: "/minimo", label: "Estoque mínimo", icon: TrendingDown },
    ],
  },
  {
    secao: "Operações",
    itens: [
      { to: "/tarefas", label: "Respostas Tarefas", icon: Inbox },
      { to: "/importar", label: "Importar Cronos", icon: Download },
      { to: "/producao", label: "Recebimento (Produção)", icon: Factory, badge: "pallets" },
      { to: "/conferencia", label: "Conferência", icon: ClipboardCheck },
    ],
  },
  {
    secao: "Controle",
    itens: [
      { to: "/inventario", label: "Inventário", icon: ClipboardList, badge: "inventarios" },
      { to: "/ajustes", label: "Ajustes", icon: SlidersHorizontal, badge: "ajustes" },
    ],
  },
  {
    secao: "Avarias & Devoluções",
    itens: [
      { to: "/avarias", label: "Avarias", icon: ShieldAlert, badge: "avarias" },
      { to: "/devolucoes", label: "Devoluções", icon: Undo2, badge: "devolucoes" },
    ],
  },
  {
    secao: "Análises",
    itens: [
      { to: "/cobertura", label: "Cobertura", icon: Gauge },
      { to: "/relatorio", label: "Relatório diário", icon: FileText },
    ],
  },
  {
    secao: "Administração",
    itens: [
      { to: "/cadastros", label: "Cadastros auxiliares", icon: FolderCog },
      { to: "/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
];

/** Grupo e item da tela aberta (para o caminho "Grupo › Tela" do cabeçalho). */
function localDaTela(caminho: string) {
  for (const g of MENU) {
    const item = g.itens.find((n) => n.to === caminho);
    if (item) return { secao: g.secao, item };
  }
  return null;
}

/** Tira o emoji do começo do título (o ícone agora vem do menu). */
const semEmoji = (t: string) => t.replace(/^[^\p{L}\p{N}]+/u, "").trim();

// Preferências do menu ficam lembradas neste navegador
const CHAVE_MENU = "primavera-menu-recolhido";
const CHAVE_COMPACTO = "primavera-menu-compacto";
function lerJson<T>(chave: string, padrao: T): T {
  try {
    const v = localStorage.getItem(chave);
    return v ? (JSON.parse(v) as T) : padrao;
  } catch {
    return padrao;
  }
}
function gravarJson(chave: string, v: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(v));
  } catch {
    /* sem espaço: só não lembra */
  }
}

export function AppShell({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const caminho = useRouterState({ select: (r) => r.location.pathname });
  const s = useAppState();
  const [busca, setBusca] = useState(false);
  const [recolhidas, setRecolhidas] = useState<string[]>([]);
  const [compacto, setCompacto] = useState(false);
  const [tema, setTema] = useState<Tema>("escuro");
  const [menuCelular, setMenuCelular] = useState(false);
  // Logo pequena no cabeçalho (volta o "P" se a imagem ainda não subiu)
  const [logoOk, setLogoOk] = useState(true);
  // No celular, o menu fecha sozinho ao trocar de tela
  useEffect(() => setMenuCelular(false), [caminho]);
  // Menu só de ícones vale no computador; no celular o menu abre sempre completo
  const mini = compacto && !menuCelular;
  useEffect(() => {
    setRecolhidas(lerJson<string[]>(CHAVE_MENU, []));
    setCompacto(lerJson(CHAVE_COMPACTO, false));
    setTema(lerTema());
  }, []);
  const alternarSecao = (secao: string) =>
    setRecolhidas((atual) => {
      const nova = atual.includes(secao) ? atual.filter((x) => x !== secao) : [...atual, secao];
      gravarJson(CHAVE_MENU, nova);
      return nova;
    });
  const alternarCompacto = () =>
    setCompacto((c) => {
      gravarJson(CHAVE_COMPACTO, !c);
      return !c;
    });
  const stale =
    s.ultimaAtualizacao &&
    Date.now() - new Date(s.ultimaAtualizacao).getTime() > s.rules.horasDesatualizado * 36e5;
  const local = localDaTela(caminho);
  const IconeTela = local?.item.icon;
  const usuario = s.rules.usuario || "Usuário deste computador";

  // Contadores que aparecem ao lado dos itens do menu
  const badges = {
    ajustes: s.ajustes.filter((a) => a.status === "pendente" || a.status === "aprovado").length,
    pallets:
      s.pallets.filter((p) => p.status !== "lancado").length +
      (s.recebimentos ?? []).filter((f) => f.status !== "lancada").length,
    inventarios: s.inventarios.filter((i) => i.etapa !== "finalizado").length,
    avarias: s.ocorrencias.filter((o) => o.tipo === "avaria" && o.status === "nova").length,
    devolucoes: s.ocorrencias.filter(
      (o) =>
        o.tipo === "devolucao" &&
        (o.status === "aguardando_comercial" || o.status === "aguardando_financeiro"),
    ).length,
  };

  // Atalho Ctrl+K (ou Cmd+K no Mac) abre a busca rápida de produtos
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBusca(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-screen">
      {/* Fundo escuro atrás do menu no celular */}
      {menuCelular && (
        <div
          className="mv-entrar fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={() => setMenuCelular(false)}
        />
      )}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-2xl transition-[transform,width] duration-200 md:sticky md:top-0 md:z-auto md:translate-x-0 md:shadow-none ${menuCelular ? "translate-x-0" : "-translate-x-full"} ${compacto ? "md:w-[4.25rem]" : "md:w-64"}`}
      >
        <button
          onClick={() => setMenuCelular(false)}
          className="absolute right-3 top-5 rounded-md p-1 text-sidebar-foreground/70 hover:text-sidebar-foreground md:hidden"
          aria-label="Fechar menu"
        >
          <X className="h-5 w-5" />
        </button>
        {/* Marca: logo da empresa (com o "P" de volta se a imagem faltar) */}
        <div className={`flex items-center gap-3 py-5 ${mini ? "justify-center px-2" : "px-5"}`}>
          {mini || !logoOk ? (
            <>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-vinho font-[family-name:var(--font-display)] text-lg font-bold text-white shadow-md">
                P
              </div>
              {!mini && (
                <div className="min-w-0 leading-tight">
                  <div className="font-[family-name:var(--font-display)] text-base font-bold tracking-wide">
                    PRIMAVERA
                  </div>
                  <div className="text-[10px] font-semibold tracking-[0.28em] text-sidebar-foreground/60">
                    STOCK MANAGEMENT
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="min-w-0 leading-tight">
              <img
                src="/logo-primavera-pequena.png"
                alt="Primavera"
                className="h-9 w-auto rounded"
                onError={() => setLogoOk(false)}
              />
              <div className="mt-1 text-[10px] font-semibold tracking-[0.28em] text-sidebar-foreground/60">
                STOCK MANAGEMENT
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-3 overflow-y-auto px-2 pb-4">
          {MENU.map((g) => {
            // A seção da tela aberta nunca fica recolhida
            const ativa = g.itens.some((n) => n.to === caminho);
            const aberta = mini || ativa || !recolhidas.includes(g.secao);
            const pendencias = g.itens.reduce((t, n) => t + (n.badge ? badges[n.badge] : 0), 0);
            return (
              <div key={g.secao}>
                {!mini && (
                  <button
                    onClick={() => alternarSecao(g.secao)}
                    aria-expanded={aberta}
                    className="flex w-full items-center gap-2 px-3 pb-1 text-left text-[10px] font-bold uppercase tracking-[0.18em] text-sidebar-foreground/50 transition-colors hover:text-sidebar-foreground"
                  >
                    <span className="flex-1">{g.secao}</span>
                    {!aberta && pendencias > 0 && (
                      <span className="rounded-full bg-sidebar-primary px-1.5 font-mono text-[10px] text-sidebar-primary-foreground">
                        {pendencias}
                      </span>
                    )}
                    <ChevronDown
                      className={`h-3 w-3 transition-transform duration-200 ${aberta ? "" : "-rotate-90"}`}
                    />
                  </button>
                )}
                {mini && <div className="mx-3 mb-1 border-t border-sidebar-border" />}
                {aberta && (
                  <div className="mv-entrar space-y-0.5">
                    {g.itens.map((n) => (
                      <Link
                        key={n.to}
                        to={n.to}
                        title={mini ? n.label : undefined}
                        activeOptions={{ exact: true }}
                        className={`mv-troca group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground ${mini ? "justify-center" : ""}`}
                        activeProps={{
                          className:
                            "!bg-sidebar-accent !text-sidebar-foreground font-semibold shadow-[inset_3px_0_0_var(--sidebar-primary)]",
                        }}
                      >
                        <n.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                        {!mini && <span className="flex-1 truncate">{n.label}</span>}
                        {n.badge && badges[n.badge] > 0 && (
                          <span
                            className={`mv-entrar rounded-full bg-sidebar-primary px-1.5 font-mono text-[11px] font-bold text-sidebar-primary-foreground ${mini ? "absolute right-1 top-0.5 text-[9px]" : ""}`}
                          >
                            {badges[n.badge]}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Rodapé: usuário, fonte dos dados, instalar e recolher */}
        <div className="border-t border-sidebar-border px-3 py-3 text-xs">
          <div className={`flex items-center gap-3 ${mini ? "justify-center" : "px-2"}`}>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent">
              <UserRound className="h-4 w-4" />
            </div>
            {!mini && (
              <div className="min-w-0">
                <div className="truncate font-semibold">{usuario}</div>
                <div className="truncate text-sidebar-foreground/60">Logística · Estoque</div>
              </div>
            )}
          </div>
          {!mini && (
            <div className="mt-3 px-2 text-sidebar-foreground/60 [@media(max-height:820px)]:hidden">
              Fonte:{" "}
              <span className="text-sidebar-foreground">
                {s.fonte ? fonteLabel[s.fonte] : "sem dados"}
              </span>{" "}
              · Cronos somente leitura
              <InstalarApp />
            </div>
          )}
          <button
            onClick={alternarCompacto}
            className="mt-2 hidden w-full items-center justify-center gap-2 rounded-lg py-1.5 md:flex text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
            title={compacto ? "Abrir menu" : "Recolher menu"}
          >
            {compacto ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" /> Recolher menu
              </>
            )}
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b bg-background/85 px-4 py-3 backdrop-blur md:px-8 md:py-4">
          <div className="flex min-w-0 items-start gap-3">
            <button
              onClick={() => setMenuCelular(true)}
              className="btn-secondary mt-0.5 !px-2.5 md:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              {local && (
                <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {local.secao} <span className="mx-1 opacity-50">›</span> {local.item.label}
                </div>
              )}
              <h1 className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-foreground md:text-2xl">
                {IconeTela && <IconeTela className="h-6 w-6 text-primary" strokeWidth={1.9} />}
                {semEmoji(title)}
              </h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${!s.ultimaAtualizacao ? "bg-muted-foreground" : stale ? "bg-warning" : "bg-ok"}`}
                />
                Atualizado: <span className="font-mono">{fmtDate(s.ultimaAtualizacao)}</span>
                {s.ultimaAtualizacao && <span>· {ageText(s.ultimaAtualizacao)}</span>}
                {stale && <span className="font-medium text-warning">· dados desatualizados</span>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            <button
              onClick={() => setBusca(true)}
              className="btn-secondary !px-3"
              title="Buscar produto (Ctrl+K)"
            >
              <Search className="h-4 w-4" />
              <kbd className="hidden rounded bg-muted px-1.5 font-mono text-[10px] text-muted-foreground xl:inline">
                Ctrl+K
              </kbd>
            </button>
            <button
              onClick={() => setTema(alternarTema())}
              className="btn-secondary !px-3"
              title={tema === "escuro" ? "Mudar para tema claro" : "Mudar para tema escuro"}
              aria-label="Alternar tema claro/escuro"
            >
              {tema === "escuro" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Notificacoes />
          </div>
        </header>
        {/* key = endereço: a cada troca de tela o conteúdo entra com movimento suave */}
        <div key={caminho} className="mv-pagina p-4 md:p-8">
          {children}
        </div>
      </main>
      {busca && <BuscaRapida onClose={() => setBusca(false)} />}
    </div>
  );
}

/** Janela de busca rápida (Ctrl+K): mostra o produto e atalhos de ação. */
function BuscaRapida({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);

  const res = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return Object.values(s.produtos)
      .filter((p) => p.codigo.toLowerCase().includes(t) || p.nome.toLowerCase().includes(t))
      .slice(0, 8)
      .map((p) => analyze(p, s.rules));
  }, [q, s.produtos, s.rules]);

  const abrir = (codigo: string) => {
    onClose();
    nav({ to: "/conferencia", search: { codigo } });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-24"
      onClick={onClose}
    >
      <div
        className="mv-entrar w-full max-w-xl overflow-hidden rounded-xl border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={ref}
          className="w-full border-b bg-transparent px-4 py-3 text-base outline-none"
          placeholder="Código ou nome do produto…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") setSel((n) => Math.min(n + 1, res.length - 1));
            if (e.key === "ArrowUp") setSel((n) => Math.max(n - 1, 0));
            if (e.key === "Enter" && res[sel]) abrir(res[sel].codigo);
          }}
        />
        <ul className="max-h-96 overflow-y-auto">
          {q && res.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">
              Nenhum produto encontrado.
            </li>
          )}
          {res.map((r, i) => (
            <li key={r.codigo}>
              <button
                onClick={() => abrir(r.codigo)}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-left ${i === sel ? "bg-muted" : ""}`}
              >
                <LevelBadge level={r.level} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{r.nome}</div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {r.codigo} · {r.motivos.join(" · ") || "sem alertas"}
                  </div>
                </div>
                <div className="font-mono text-sm">
                  {fmt(r.saldo, 2)} {r.unidade}
                </div>
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t bg-muted px-4 py-2 text-[11px] text-muted-foreground">
          Enter abre o produto na Conferência · Esc fecha
        </div>
      </div>
    </div>
  );
}

export const levelClass: Record<Level, string> = {
  critico: "bg-critical-soft text-critical",
  atencao: "bg-warning-soft text-warning",
  monitorar: "bg-monitor-soft text-monitor",
  normal: "bg-ok-soft text-ok",
};

export function LevelBadge({ level, text }: { level: Level; text?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${levelClass[level]}`}
    >
      {levelEmoji[level]} {text ?? levelLabel[level]}
    </span>
  );
}

export function EmptyData() {
  return (
    <div className="card flex flex-col items-center gap-3 border-dashed p-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-2xl">
        📭
      </div>
      <div>
        <h2 className="font-semibold text-foreground">Ainda não há dados para mostrar</h2>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          Envie os relatórios do Cronos (Inventário, Curva ABC e Movimentação) em{" "}
          <b>Respostas Tarefas</b> ou importe uma planilha para começar.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Link to="/tarefas" className="btn-primary">
          <FilePenLine className="h-4 w-4" /> Enviar relatórios do dia
        </Link>
        <Link to="/importar" className="btn-secondary">
          <FileUp className="h-4 w-4" /> Importar Chronos
        </Link>
      </div>
    </div>
  );
}
