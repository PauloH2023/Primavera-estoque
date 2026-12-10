import { createFileRoute } from "@tanstack/react-router";
import { ListPage } from "@/components/ListPage";

export const Route = createFileRoute("/estoque")({
  head: () => ({
    meta: [
      { title: "Estoque — PRIMAVERA Estoque" },
      { name: "description", content: "Todos os produtos importados do Chronos." },
      { property: "og:title", content: "Estoque — PRIMAVERA Estoque" },
      { property: "og:description", content: "Todos os produtos importados." },
    ],
  }),
  component: () => (
    <ListPage
      title="📦 Estoque"
      info="Todos os produtos do último arquivo importado, ordenados por prioridade."
      filter={() => true}
      cols={["saldo", "minimo", "consumo", "cobertura", "score", "status"]}
    />
  ),
});
