<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application rules
- Keep report schemas, exact-quote validation and unique-attempt metric calculations in the reports feature module so UI and future server analysis share the same contract.
- Never substitute canned results or browser-local report persistence for real analysis and saving; surface the real failure instead.
- Run resume analysis through the authenticated TanStack server function (`src/lib/reports.functions.ts`). The server calls DeepSeek through Polza.ai from `src/lib/reports.server.ts`.
- Users get an anonymous Supabase session; analysis results are saved by the server via save_analysis_report and read by owners through RLS. Only the authenticated server function may mark advice confirmation and download actions on a report owned by the session.
- Apply the reviewed schema only after explicit approval; draft SQL in docs is not an applied migration.
- Read `POLZA_API_KEY` from the server environment. Keep native TLS verification enabled and save only schema- and quote-validated reports.
