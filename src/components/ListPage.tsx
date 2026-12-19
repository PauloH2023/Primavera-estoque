import { type ReactNode } from "react";
import { AppShell, EmptyData } from "./AppShell";
import { ProductTable, type Col } from "./ProductTable";
import { useAnalysis, useAppState, type Analysis } from "@/lib/store";

export function ListPage({
  title,
  info,
  filter,
  cols,
  acao,
}: {
  title: string;
  info: string;
  filter: (a: Analysis) => boolean;
  cols: Col[];
  /** Conteúdo extra acima da tabela (ex.: botão "Cadastrar produto"). */
  acao?: ReactNode;
}) {
  const s = useAppState();
  const rows = useAnalysis().filter(filter);
  return (
    <AppShell title={title}>
      <p className="mb-4 text-sm text-muted-foreground">{info}</p>
      {acao}
      {Object.keys(s.produtos).length === 0 ? (
        <EmptyData />
      ) : (
        <ProductTable rows={rows} cols={cols} />
      )}
    </AppShell>
  );
}
