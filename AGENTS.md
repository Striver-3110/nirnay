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

## Project architecture
- Keep shared quiz papers and learner-owned progress in Lovable Cloud, with quiz generation and scheduled callbacks inside TanStack server boundaries so private writes and model calls stay server-side.
- Run daily research and Gemini generation through the linked server-side connector; validate question and briefing payloads before saving so the learner interface only consumes typed, public paper data.
- Hydrate learner progress only when the authenticated identity initializes, preserving intervening local edits and serializing saves so stale reads or writes cannot erase answers.
- Treat generated content as practice, not verified exact PYQs; require taxonomy metadata and citations from fetched news sources before storing a paper and briefing together.
- Prefer Gemini Flash Lite for daily generation, retry one transient 503 once, then try latest Gemini Flash only; avoid Pro fallback to keep provider costs low.
