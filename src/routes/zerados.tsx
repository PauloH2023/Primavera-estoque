import { createFileRoute } from "@tanstack/react-router";
import { ListPage } from "@/components/ListPage";

export const Route = createFileRoute("/zerados")({
  head: () => ({
    meta: [
      { title: "Estoque zerado — PRIMAVERA Estoque" },
      { name: "description", content: "Produtos com saldo igual a zero." },
      { property: "og:title", content: "Estoque zerado — PRIMAVERA Estoque" },
      { property: "og:description", content: "Produtos com saldo igual a zero." },
    ],
  }),
  component: () => (
    <ListPage
      title="⚠️ Estoque Zerado"
      info="Produtos com saldo igual a 0."
      filter={(a) => a.zerado}
      cols={["saldo", "minimo", "consumo", "status", "acao"]}
    />
  ),
});
