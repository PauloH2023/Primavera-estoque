/**
 * ============================================================================
 * PRIMAVERA Estoque — avisos.ts (Central de notificações)
 * ----------------------------------------------------------------------------
 * Os avisos são CALCULADOS a partir dos dados do app, toda vez que a tela
 * abre. Não ficam guardados: quando o problema é resolvido, o aviso some
 * sozinho. Cada aviso leva para a tela onde se resolve.
 * ============================================================================
 */
import type { State } from "./store";

export type NivelAviso = "critico" | "atencao" | "info";

export type Aviso = {
  id: string;
  nivel: NivelAviso;
  titulo: string;
  detalhe: string;
  rota:
    | "/tarefas"
    | "/ajustes"
    | "/producao"
    | "/inventario"
    | "/conferencia"
    | "/registro"
    | "/negativos"
    | "/cadastro"
    | "/avarias"
    | "/devolucoes";
};

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Lista os avisos do momento, do mais grave para o menos grave. */
export function listarAvisos(s: State, agora = Date.now()): Aviso[] {
  const avisos: Aviso[] = [];
  const produtos = Object.values(s.produtos);

  if (!s.ultimaAtualizacao || produtos.length === 0) {
    avisos.push({
      id: "sem-dados",
      nivel: "atencao",
      titulo: "Sem dados do Cronos",
      detalhe: "Envie os relatórios do dia em Respostas Tarefas.",
      rota: "/tarefas",
    });
  } else if (agora - new Date(s.ultimaAtualizacao).getTime() > s.rules.horasDesatualizado * 36e5) {
    avisos.push({
      id: "desatualizado",
      nivel: "atencao",
      titulo: "Dados desatualizados",
      detalhe: `Última atualização há mais de ${s.rules.horasDesatualizado} h.`,
      rota: "/tarefas",
    });
  }

  const negativos = produtos.filter((p) => p.saldo < 0).length;
  if (negativos)
    avisos.push({
      id: "negativos",
      nivel: "critico",
      titulo: plural(negativos, "produto com saldo negativo", "produtos com saldo negativo"),
      detalhe: "Verifique e trate antes de novas saídas.",
      rota: "/negativos",
    });

  const acimaMax = produtos.filter((p) => {
    const max = s.fichas[p.codigo]?.maximo;
    return max != null && p.saldo > max;
  }).length;
  if (acimaMax)
    avisos.push({
      id: "acima-maximo",
      nivel: "atencao",
      titulo: plural(
        acimaMax,
        "produto acima do estoque máximo",
        "produtos acima do estoque máximo",
      ),
      detalhe: "Veja o filtro “acima do máximo” em Produtos e mínimos.",
      rota: "/cadastro",
    });

  const novas = s.ocorrencias.filter((o) => o.tipo === "avaria" && o.status === "nova").length;
  if (novas)
    avisos.push({
      id: "avarias-novas",
      nivel: "atencao",
      titulo: plural(novas, "avaria nova sem tratamento", "avarias novas sem tratamento"),
      detalhe: "Analise e encaminhe na tela Avarias.",
      rota: "/avarias",
    });

  const decisao = s.ocorrencias.filter(
    (o) =>
      o.tipo === "devolucao" &&
      (o.status === "aguardando_comercial" || o.status === "aguardando_financeiro"),
  ).length;
  if (decisao)
    avisos.push({
      id: "devolucoes-decisao",
      nivel: "atencao",
      titulo: plural(decisao, "devolução aguardando decisão", "devoluções aguardando decisão"),
      detalhe: "Comercial ou Financeiro precisam se manifestar.",
      rota: "/devolucoes",
    });

  const lacres = s.ocorrencias
    .filter((o) => o.status !== "cancelada")
    .flatMap((o) => o.lacres)
    .filter((l) => l.situacao === "pendente").length;
  if (lacres)
    avisos.push({
      id: "lacres-pendentes",
      nivel: "info",
      titulo: plural(
        lacres,
        "lacre de avaria pendente de conferência",
        "lacres de avaria pendentes de conferência",
      ),
      detalhe: "Confira os sacos lacrados na tela Avarias.",
      rota: "/avarias",
    });

  const pendentes = s.ajustes.filter((a) => a.status === "pendente").length;
  if (pendentes)
    avisos.push({
      id: "ajustes-pendentes",
      nivel: "atencao",
      titulo: plural(pendentes, "ajuste aguardando motivo", "ajustes aguardando motivo"),
      detalhe: "Escolha o motivo e aprove ou rejeite.",
      rota: "/ajustes",
    });

  const aprovados = s.ajustes.filter((a) => a.status === "aprovado").length;
  if (aprovados)
    avisos.push({
      id: "ajustes-aprovados",
      nivel: "atencao",
      titulo: plural(aprovados, "ajuste para lançar no Chronos", "ajustes para lançar no Chronos"),
      detalhe: "Depois de corrigir no Chronos, marque como lançado.",
      rota: "/ajustes",
    });

  const pallets = s.pallets.filter((p) => p.status !== "lancado").length;
  const fichasALancar = (s.recebimentos ?? []).filter((f) => f.status === "finalizada").length;
  if (fichasALancar)
    avisos.push({
      id: "recebimentos",
      nivel: "atencao",
      titulo: plural(
        fichasALancar,
        "ficha de recebimento para lançar no Cronos",
        "fichas de recebimento para lançar no Cronos",
      ),
      detalhe: "Depois de lançar a entrada no Cronos, marque como lançada.",
      rota: "/producao",
    });
  if (pallets)
    avisos.push({
      id: "pallets",
      nivel: "info",
      titulo: plural(pallets, "pallet da produção em aberto", "pallets da produção em aberto"),
      detalhe: "Receber, conferir e lançar.",
      rota: "/producao",
    });

  const inventarios = s.inventarios.filter((i) => i.etapa !== "finalizado").length;
  if (inventarios)
    avisos.push({
      id: "inventarios",
      nivel: "info",
      titulo: plural(inventarios, "inventário em andamento", "inventários em andamento"),
      detalhe: "Conclua as contagens e a conciliação.",
      rota: "/inventario",
    });

  if (s.conferencias.some((c) => c.status === "aberta"))
    avisos.push({
      id: "conferencia",
      nivel: "info",
      titulo: "Conferência aberta",
      detalhe: "Finalize para gerar os ajustes das diferenças.",
      rota: "/conferencia",
    });

  const registros = s.registros.filter((r) => r.situacao === "pendente").length;
  if (registros)
    avisos.push({
      id: "registros",
      nivel: "info",
      titulo: plural(registros, "anotação pendente", "anotações pendentes"),
      detalhe: "No Registro do Mês.",
      rota: "/registro",
    });

  const ordem: Record<NivelAviso, number> = { critico: 0, atencao: 1, info: 2 };
  return avisos.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
}
