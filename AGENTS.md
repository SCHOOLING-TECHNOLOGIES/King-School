# KING SCHOOL — instructions for Codex and contributors

Product: KING SCHOOL by SCHOOLING TECHNOLOGIES, multi-school school-management platform for the DRC. UI is French-first and mobile-first.
Source of truth for this workstream:
1. `docs/DECISIONS_PRODUIT_SAAS_PILOTE_2026-12-29.md`
2. `BUSINESS_RULES.md`
3. `docs/ARCHITECTURE_OPT_GATEWAY_OMNIROUTE_2026-12-29.md`
4. `roadmap.md`
5. The developer requirements V2.0, except where explicitly amended by the 29 December 2026 Product Owner decision.

## Tooling and ownership
- Work independently of Lovable. Do not require Lovable editor, Lovable database management or Lovable AI Gateway for new work.
- GitHub branches and pull requests are the change-management source of truth. Never force-push, rewrite published history, or push unreviewed work to `main`.
- Supabase is the managed PostgreSQL/Auth/Storage/backend platform. Keep migrations versioned in `supabase/migrations/`; do not apply schema changes to the live project by ad-hoc SQL.
- Before schema work, inspect the connected project's actual migrations, DDL, RLS, grants, Edge Functions and data presence. Create a backup/restore plan and test on a Supabase Preview/isolated project. Review the diff and obtain Product Owner/security approval before applying to production.
- Generated files must not be edited manually where the generator owns them.
- No secret values in Git, tests, fixtures, prompts, logs, client bundles or public variables. Never put a service-role key in browser code or `VITE_*`.
- Keep a clean working tree and preserve pre-existing work. Run the project's test, typecheck/build and targeted security checks before opening a PR.

## Business rules
1. A missing grade is `NULL`, never zero.
2. Rank is computed only when every required grade of the class is present.
3. An unpaid SaaS subscription must not automatically block access to grades, report cards or existing school data. Any stronger suspension policy requires a separate Product Owner decision.
4. An incident counts only after validation by an authorised role.
5. Each CDF payment keeps its own exchange rate; never recompute retroactively.
6. KING SCHOOL does not collect ordinary school fees, minerval, school balances or cashier receipts. No per-student digital contribution is in scope. The old EquityBCDC contribution concept is abandoned.
7. SaaS subscription is B2B: the school pays; the Parent portal is included and parents do not buy a KING SCHOOL subscription.
8. SaaS billing periods are quarterly (3 months), semiannual (6 months) and annual (12 months). No monthly plan at launch.
9. Base prices net to SCHOOLING TECHNOLOGIES: Essentielle 30/55/100 USD; Pro 60/115/220 USD; Premium 120/235/460 USD for quarter/semester/year. OPT Gateway processing fees are added to the payer's amount; use the real merchant fee schedule. Do not invent fees.
10. A possible school-defined parent participation capped at 5 USD may be negotiated individually with pilot promoters. It is not a KING SCHOOL subscription or a platform contribution. Do not automate or collect it until amount basis, period, consent and contract are approved.
11. Full accounting and bespoke secretariat processes are custom/on-demand only, isolated by school and explicit permissions; not part of the standard school-management package.
12. IA is commercially generous with no restrictive public token counter at launch, but must have internal fair-use, rate/cost controls and per-school metering. No model may override authorisation or validate grades, reports, attendance, sanctions or payments.
13. Every sensitive change writes an append-only `journal` record (author, action, before, after).
14. A parent sees only published information for their own linked children; a teacher only their authorised classes/subjects. School tenants are isolated with RLS and server-side checks.
15. `caisse` is a legacy role with no active ordinary-finance access; do not grant new finance powers by implication.
16. Every action ends with a visible success/error confirmation.

## Architecture
- Sign-in identifier is the phone number. `src/lib/telephone.ts` normalises it and derives the internal auth address; never show that address or ask for an e-mail.
- No public sign-up or passwordless demo entry. Accounts are created only by authorised server functions.
- Cumulative roles follow the current V2 rules: one active context at a time; only DA + DE may be combined within one school. Never store roles in user-editable profile metadata.
- Every school-owned row carries `etablissement_id`; policies scope by active school/context and deny inactive/revoked accounts and schools.
- Sensitive writes go through server functions that validate authenticated user, active role, school membership and resource scope, then write an audit event.
- Do not widen the `profiles` SELECT policy if it exposes phone numbers; expose safe names through a dedicated function/view.
- Server function failures return the project's standard structured result (e.g. `{ ok: false, erreur }`) rather than leaking stack traces or producing accidental HTML errors.
- Offline entries use the existing synchronisation/outbox layer. Do not claim offline write support unless replay, idempotency, conflict handling and data retention are tested.
- `public/sw.js` must never cache server-function responses or anything containing school data.
- UI uses the existing primitives in `src/components/ks/`; respect the 440px mobile column and responsive breakpoints already defined. Complete the mobile responsive experience before adding desktop-only complexity.
- Permission, calculation, import validation, subscription resolver and webhook/idempotency rules require automated tests.

## Payments — OPT Gateway
- OPT Gateway is for school SaaS subscriptions only.
- All API calls, quote calculation and checkout creation happen server-side.
- Base subscription amount is calculated from the school, current active enrollment, chosen plan and allowed billing period. Ignore client-supplied price, school ID and status until validated against the authenticated context.
- Add the OPT Gateway's actual processing fees to the payer's total so SCHOOLING TECHNOLOGIES receives its base net tariff. The exact surcharge formula depends on the merchant contract and fee calculation method.
- Verify webhook signatures exactly according to official OPT Gateway documentation; verify raw body, event ID, payment reference, amount, currency, school and final status; process idempotently.
- Browser redirects and screenshots are not proof of payment. Never put live keys in a test build.
- Use sandbox/test only until the merchant, callback signing, fee calculation and Product Owner approval are complete.

## AI — OmniRoute
- Use OmniRoute as the only AI routing gateway. Do not use the Lovable AI Gateway.
- Model candidates: Mistral Large 4 (pedagogical assistant primary), Gemini 3.1 Flash-Lite (quick/high-volume structured tasks), DeepSeek V4 Pro (complex analysis/fallback). Verify exact model IDs with OmniRoute before coding.
- Calls are server-side only. One logical assistant per establishment; each task is routed by task type, quality, latency, availability and cost.
- RAG and tools are filtered by school, active role and Parent-child relationship before retrieval; never rely on prompts alone for access control.
- IA output is advisory; a human authorised role validates school decisions. Minimise personal data, especially children's information.
- Track model, school, usage, cost, latency, errors and fallback without logging unnecessary sensitive prompt content.

## Pricing tiers and pilot
- Essentielle reference band: 1–600 students; Pro: 601–1,200; Premium: 1,201+.
- The 10% growth allowance is a renewal grace for an existing subscriber, not a new-school discount: no mid-period price change; if enrollment crosses the tier threshold by at most 10%, a one-renewal grace may be granted; above that, upgrade at the next renewal after notice. This rule must remain configurable and is subject to pilot review.
- All three tiers share the core academic/parent experience (students, registration, classes, grades, bulletins, attendance, discipline, timetable, Parent portal, messaging, core statistics, CSV/XLSX import/export and print-ready PDF bulletins).
- Pro differentiates through advanced reports, operational indicators, exception alerts and more granular permissions.
- Premium differentiates through promoter/multi-school consolidated dashboards, strategic indicators, custom permissions and priority support.
- Initial pilot onboarding, first reasonable data import and first training are included without extra charge. Post-pilot training and bespoke work may be charged only after a separate decision/offer.
