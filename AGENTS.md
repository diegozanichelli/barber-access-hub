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

## Project rules
- Expense category is stored as a `[Category] ` prefix in `transactions.description` (see `src/lib/expense-categories.ts`); always read it with `splitExpenseDescription`. Why: schema migrations are disabled for this project, so no dedicated column exists.
- Monthly DRE numbers come only from `src/lib/dre.ts` (`buildDreRows`), shared by screen, PDF and Excel. Why: the three outputs must never disagree.
- PDF/Excel libraries (`jspdf`, `write-excel-file`, `read-excel-file`) are loaded with dynamic `import()` inside handlers only. Why: they are browser-only and heavy; a static import breaks SSR and bloats every page.
- Cash counts are blind: while a shift is open or pending handover, no operator screen or server response may show the expected drawer total or whether the count is short/over; every check is logged in `cash_count_attempts` (auditor-only) by `count-attempts-store.server.ts`. Why: any hint lets someone adjust the numbers until they match, hiding a shortage.
- Report periods and day grouping use Manaus time (UTC-4), never the browser's or UTC. Why: evening sales otherwise fall on the next day.
- AI shift investigation: fixed clues live in `src/lib/shift-investigation.ts` (pure, tested); the model call lives only in `shift-investigation.server.ts` and receives those clues plus the shift's rows. Why: the clues must stay checkable without the model.
- AI memory: `shift_verdicts` holds the real cause confirmed by the Auditor (written only by `saveShiftVerdict`); past cases and confirmed causes are assembled in `investigation-memory.ts` (pure, tested) and sent as precedent, never as proof, and a shift's own verdict is never sent. Why: feeding the AI its own unverified guesses would make it repeat its mistakes.
- AI reports are stored in `shift_investigations` (written only by `shift-investigation-store.server.ts` with the service role, readable only by the Auditor). Automatic runs start from the operator's browser after a divergent closing/handover and are finished by the Auditor panel catch-up; never move the model call into the closing request or `waitUntil`. Why: the call takes up to a minute, Workers cut background work after 30 s, and a failed analysis must never block a closing.
- Cash moved while the register was closed: reported at a divergent handover into `off_shift_movements`, and on Auditor approval (`decide_off_shift_movement`) posted to the PREVIOUS shift, dated after its closing. Never post it to the new shift, and never tell the operator whether the amounts explain the difference. Why: the new shift opens with the counted total, so that money is already in it; and a hint would break the blind count.
- Direct inserts into `transactions` are validated by the `transactions_validate_direct` trigger (0007), which only acts when `current_user` is `authenticated`/`anon`; a new category, payment method or receipt rule in the screen must change that function too, in a new migration. Keep it SECURITY INVOKER. Why: the screen alone can be bypassed, and definer functions (reversal, approved off-shift movements) follow their own rules.
- The MCP server for outside assistants lives in `src/lib/mcp/` (one read-only tool per file, all through `resolveCaller` and the caller's OAuth token, never the service role); `src/routes/mcp.ts` and `src/routes/[.well-known]/` are generated. Tools must obey the blind-count rule: no totals or open-shift transactions for non-auditors. Why: an assistant could otherwise add up the expected drawer for the operator.
- `shifts.expected_closing_total` is written at closing and then kept in step by the `transactions_sync_expected_closing` trigger (0008), which adds only the effect of each reversal, edit, deletion or relaunch; entries dated after the closing never count. A new cash rule must change `shift_expected_cash` and `transaction_cash_effect` together. Never recompute old shifts in bulk. Why: a stale expected total hides or invents a shortage, and some old closings carry manual adjustments a recompute would undo.
- Closing reminders are sent by the separate Rotinas Roots app, which reads `GET /api/public/turnos-abertos` with its key in `x-api-key`; the key lives only in the Rotinas database vault, and this app keeps just its SHA-256 (`ROTINAS_KEY_SHA256` in `src/lib/open-shifts-api.ts`). It may return only shift id, unit and opening time, never amounts or who opened. Why: the answer becomes a WhatsApp message to the operator, and the count is blind.
