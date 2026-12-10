import { AppShell, EmptyData } from "./AppShell";
import { ProductTable, type Col } from "./ProductTable";
import { useAnalysis, useAppState, type Analysis } from "@/lib/store";

export function ListPage({
  title,
  info,
  filter,
  cols,
}: {
  title: string;
  info: string;
  filter: (a: Analysis) => boolean;
  cols: Col[];
}) {
  const s = useAppState();
  const rows = useAnalysis().filter(filter);
  return (
    <AppShell title={title}>
      <p className="mb-4 text-sm text-muted-foreground">{info}</p>
      {Object.keys(s.produtos).length === 0 ? (
        <EmptyData />
      ) : (
        <ProductTable rows={rows} cols={cols} />
      )}
    </AppShell>
  );
}
