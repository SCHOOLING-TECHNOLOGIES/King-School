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

## Kin School — project rules

Product: Kin School (by SCHOOLING TECHNOLOGIES), multi-school school-management platform for DRC schools. UI is 100% French. Product source of truth: the 28 December 2026 Cahier des charges V2.0, `BUSINESS_RULES.md`, then `roadmap.md`.

### Business rules (re-read before every phase)
1. A missing grade is never zero. Why: averages must not punish unrecorded marks.
2. Rank is computed only when every required grade of the class is present.
3. An unpaid balance never blocks access to grades or report cards.
4. An incident counts only after validation by an authorised role.
5. Each CDF payment keeps its own exchange rate; never recompute retroactively.
6. Ordinary school fees are out of scope. Do not show or allow cashier, minerval, school-balance, or receipt flows. The separate V2 student contribution requires a signed bank agreement and a verified server integration before activation.
7. Every sensitive change writes a `journal` row (author, action, before, after).
8. A parent sees only published information for their own linked children; a teacher only their classes/subjects.
9. `caisse` is a legacy role with no active finance access; do not assign it to new accounts.
10. Every action ends with a visible confirmation (toast).

### Architecture
- Sign-in identifier is the phone number. `src/lib/telephone.ts` normalises it and derives the internal auth address; never show that address or ask for an e-mail. Why: parents have no e-mail.
- No public sign-up (disabled in auth settings) and no passwordless demo entry. Accounts are created only by server functions in `src/lib/comptes.functions.ts`.
- Cumulative roles: `user_roles` holds one row per account, the ACTIVE role; `roles_attribues` holds every assigned role. Only `admin` + `direction` may be assigned together, and exactly one role is active at a time. All RLS and server checks use the active role only. Switch with `choisirRoleActif`, assign with `definirRolesCompte`; valid combinations are in `rolesCompatibles` (`src/lib/permissions.ts`). Never store roles on `profiles`. The historical SQL under `docs/propositions-schema/` is not the V2 migration plan.
- Phone numbers are masked in every list (`masquerTelephone`); a full number comes only from `voirTelephoneCompte`, which writes to `journal`.
- Offline entries go through `src/lib/mode-temporaire.ts` and are sent only by `BandeauReseau` (`src/lib/synchronisation.ts`), never by a panel. Each entry carries the role that made it.
- `public/sw.js` must never cache server-function responses or anything containing school data.
- Every school-owned table carries `etablissement_id`; policies scope by `current_etablissement_id()` and `has_role()`, both of which deny inactive accounts and schools. Why: schools must never see each other.
- Phase-1 tables grant only SELECT to `authenticated`; writes go through server functions that check the actor with `chargerActeur` + `peutGererCompte` (`src/lib/permissions.ts`), then use the admin client and write to `journal`.
- Do not widen the `profiles` SELECT policy (it exposes phone numbers); expose names to other roles through a dedicated function or view.
- Expected failures in server functions return `{ ok: false, erreur }` via `executer`; do not throw them. Why: the request middleware turns thrown errors into an HTML 500.
- Tabs per role live in `src/lib/roles.ts` (`ONGLETS`); routes are `/app/$onglet`, guarded in `beforeLoad`. A new module fills its tab in `src/routes/_authenticated/app.$onglet.tsx`.
- UI primitives are in `src/components/ks/` (Carte, Chip, Champ, BottomSheet, EtatVide, AppShell); forms open in `BottomSheet`. Layout is responsive from one DOM: below 600px the app keeps its 440px phone column and bottom tab bar; `md:` (600px) is the tablet layout with a compact icon rail, `tab:` (768px) puts panels side by side, `lg:` (1024px) shows the full side menu. From `md:` up `BottomSheet` is a centred dialog. Put larger layouts only behind `md:`/`tab:`/`lg:`/`xl:` so the phone version never changes. `Colonne` is for screens outside the shell.
- Colours are tokens in `src/styles.css` (brand, sun, ok/warn/bad/info + `-soft`); theme key in localStorage is `scolink-theme`.
- Permission and calculation rules get a test in `src/test/`.
