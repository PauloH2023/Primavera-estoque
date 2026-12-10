import { createFileRoute } from "@tanstack/react-router";
import { ListPage } from "@/components/ListPage";

export const Route = createFileRoute("/minimo")({
  head: () => ({
    meta: [
      { title: "Abaixo do mínimo — PRIMAVERA Estoque" },
      { name: "description", content: "Produtos com saldo abaixo do estoque mínimo." },
      { property: "og:title", content: "Abaixo do mínimo — PRIMAVERA Estoque" },
      { property: "og:description", content: "Produtos abaixo do estoque mínimo." },
    ],
  }),
  component: () => (
    <ListPage
      title="📉 Abaixo do Estoque Mínimo"
      info="Saldo atual menor que o estoque mínimo informado no arquivo importado."
      filter={(a) => a.abaixoMinimo}
      cols={["saldo", "minimo", "diferenca", "cobertura", "risco", "status"]}
    />
  ),
});
