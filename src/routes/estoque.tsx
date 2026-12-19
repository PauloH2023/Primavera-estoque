import { useState } from "react";
import { Plus } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { FormularioProdutoManual } from "@/components/FormularioProdutoManual";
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
  component: Estoque,
});

function Estoque() {
  const [cadastro, setCadastro] = useState(false);
  const [ok, setOk] = useState("");
  return (
    <ListPage
      title="📦 Estoque"
      info="Todos os produtos do último arquivo importado, ordenados por prioridade."
      filter={() => true}
      cols={["saldo", "minimo", "consumo", "cobertura", "score", "status"]}
      acao={
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <button
              className="btn-primary"
              onClick={() => {
                setCadastro(true);
                setOk("");
              }}
            >
              <Plus className="h-4 w-4" /> Cadastrar produto
            </button>
            {ok && <p className="text-sm text-ok">{ok}</p>}
          </div>
          {cadastro && (
            <div className="mb-4">
              <FormularioProdutoManual
                onSalvar={(p) => {
                  setCadastro(false);
                  setOk(`Produto ${p.codigo} · ${p.nome} cadastrado.`);
                }}
                onCancelar={() => setCadastro(false)}
              />
            </div>
          )}
        </>
      }
    />
  );
}
