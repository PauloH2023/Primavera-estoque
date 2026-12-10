import { createFileRoute } from "@tanstack/react-router";
import { ListPage } from "@/components/ListPage";

export const Route = createFileRoute("/negativos")({
  head: () => ({
    meta: [
      { title: "Estoque negativo — PRIMAVERA Estoque" },
      { name: "description", content: "Produtos com saldo negativo no Chronos." },
      { property: "og:title", content: "Estoque negativo — PRIMAVERA Estoque" },
      { property: "og:description", content: "Produtos com saldo negativo." },
    ],
  }),
  component: () => (
    <ListPage
      title="🔴 Estoque Negativo"
      info="Produtos com saldo menor que zero. Conferir fisicamente e investigar a origem antes de qualquer ajuste."
      filter={(a) => a.negativo}
      cols={["saldo", "minimo", "status", "acao"]}
    />
  ),
});
