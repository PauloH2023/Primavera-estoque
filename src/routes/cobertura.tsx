import { createFileRoute } from "@tanstack/react-router";
import { ListPage } from "@/components/ListPage";

export const Route = createFileRoute("/cobertura")({
  head: () => ({
    meta: [
      { title: "Análise de cobertura — PRIMAVERA Estoque" },
      { name: "description", content: "Dias de cobertura por produto e risco de ruptura." },
      { property: "og:title", content: "Análise de cobertura — PRIMAVERA Estoque" },
      { property: "og:description", content: "Dias de cobertura e risco de ruptura." },
    ],
  }),
  component: () => (
    <ListPage
      title="📊 Análise de Cobertura"
      info="Cobertura = estoque disponível ÷ consumo médio diário. Produtos sem consumo informado não têm cobertura calculada."
      filter={() => true}
      cols={["saldo", "consumo", "cobertura", "minimo", "risco", "status"]}
    />
  ),
});
