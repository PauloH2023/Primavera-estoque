<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules (padrão "Produtos Primavera", igual ao Primavera Entregas)
- All data lives in browser localStorage via `src/lib/store.ts` (user chose single-PC offline storage); no backend.
- Stock rules (coverage, risk score, priority) are computed in `analyze()` from user-editable `Rules`, never hardcoded in UI.
- Chronos is read-only: data enters only via validated Excel/CSV import (`src/lib/importer.ts`) or Chronos PDF reports parsed and cross-checked in-browser (`src/lib/chronosPdf.ts`, Inventário = saldo base, Curva ABC = consumo/curva, Movimentação = divergências); every import is logged and snapshotted, never overwritten.
- Operational modules live in `src/lib/operacao.ts` (Conferência, Ajustes, Produção → Estoque, Inventário). They never change Chronos balances: differences become `Ajuste` records (pendente → aprovado → lançado/rejeitado) with motivo and full histórico.
- Optional Chronos API connector in `src/lib/chronosApi.ts`: GET only, fully configurable in Configurações (URL, token, routes, field paths), output goes through the same `validate()` as Excel imports.
- Visual identity shared with Primavera Entregas: vinho sidebar grouped in sections, creme background, vermelho primary, âmbar accent, Space Grotesk + Inter, Ctrl+K quick search. Tokens in `src/styles.css`.
- Code comments are in Portuguese for the owner (non-developer).
- Daily analysis ("Respostas Tarefas", `src/routes/tarefas.tsx` + `src/lib/analise/`) follows PROMPT OFICIAL — RESPOSTAS TAREFAS: KG units are excluded everywhere; only the inventory's branch (filial) is used; each report keeps its own period; nothing is invented (missing data is stated). Out of scope: Recebimento de Produção, CT-e in Cronos, envio ao financeiro.
- Real Cronos reports used by tests live in `src/test/fixtures/` and are git-ignored (company data); tests skip when absent.
- PWA: `public/manifest.webmanifest` + `public/sw.js` (registered only in production in `__root.tsx`). Bump `VERSAO` in sw.js when shipping big changes.
- Inventory groups 98.xx/99.xx (imobilizados, matéria-prima, embalagens) are excluded from the daily analysis by default; configurable in Respostas Tarefas.
- Shared motion kit: `src/movimento.css` + `src/components/Movimento.tsx` (same files go to Primavera Entregas).
- Single eligibility rule in `src/lib/elegivel.ts` (KG + material groups) enforced in `setState`/load of the main store and in the analysis engine. Do not re-implement elsewhere.
- Reference table (`/cadastro`) is only ever merged, never replaced: imports go through `previa()` → `aplicar()` in `src/lib/analise/cadastro.ts`.
