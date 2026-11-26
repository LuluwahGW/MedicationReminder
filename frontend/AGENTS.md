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

## Project rules
- Accounts and data live in the external Medication Reminder API (base URL in `src/lib/api.ts`); call it from the browser with its bearer token — do not add Lovable Cloud auth alongside it.
- The session token is stored in browser localStorage (`src/lib/auth.ts`); signed-in pages live under `src/routes/_authenticated/` (client-only layout with a token check) — add new signed-in pages there.
- All API calls go through `src/lib/api.ts` and query options in `src/lib/queries.ts`, so auth headers, 401 sign-out and error messages stay in one place.
- Reminder times are stored without a timezone and treated as the user's local wall-clock time; repeat and "taken for this dose" rules live in `src/lib/schedule.ts` with tests in `src/test/schedule.test.ts`.
- UI libraries are listed in `optimizeDeps.include` in `vite.config.ts`; add new Radix packages there to avoid the dev server loading two React copies.
