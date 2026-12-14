# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

The Vite app lives in `clientadmin/`:

- **`clientadmin/`** — Fillip Technologies enterprise admin console (:5174): organizations, users, role-based access, revenue, delivery, documents, management, and settings. See `clientadmin/README.md`.

`clientadmin/` uses `src/shared/api/http.js` + `src/shared/api/errors.js` + `src/features/auth/AuthContext.jsx` structure plus `src/shared/api/session.js` (refresh cookie `fbos_rt` / CSRF `fbos_csrf`). It accepts any user with an organization; pages and actions are gated per user by `features/auth/access.js` (permissions and role presets from `/auth/me`).

## Source layout

`@` is an alias for `src/`.

- `src/app/` — `main.jsx` (entry), `App.jsx` (routes), `layout/Layout.jsx`, `navigation.jsx`, `styles.css`.
- `src/features/<feature>/` — `pages/`, `components/`, `api.js` (that feature's endpoints), `utils.js`. Features: `auth`, `dashboard`, `organizations` (incl. `ActiveOrg` + `OrgSwitcher`), `users`, `access` (roles + `AccessEditor`), `org-units`, `calendars`, `verticals` (custom fields per form: forms list, field editor, `useFormFields`; the Verticals page), `profile`, `sessions` (where people are signed in), `notifications` (in-app inbox: bell + page), `audit-log` (security log), `customers` (revenue: customers + contacts, client services, providers and categories), `sales` (revenue: leads → opportunities → quotations → contracts, offerings, activity timeline), `billing` (revenue: invoices + credit and debit notes, write-offs, payments + allocations with per-invoice TDS, billing schedules / ready to bill, collections), `tax` (revenue: tax setup — registrations, billing settings, dated rates & rules, packs, history — and tax reports: GST vs cash, TDS withheld), `delivery` (delivery: projects with milestones, team, risks and change requests; tasks, time, handovers; workflows; delivery setup), `documents` (documents service: `DocumentPanel` for files attached to any record, document categories), `vault` (assets service secrets vault: encrypted credentials scoped to company, customers, and projects), `management` (management service: Scorecard, Planning — fiscal years and goals —, Budgets with variance, Capacity — utilization and bench).
- `src/shared/` — `api/` (`http.js` fetch wrapper + `ApiError`, `session.js`, `errors.js`, `paths.js`, `query.js` pagination/org-scope helpers), `components/`, `utils/`.

`shared/` must not import from `features/` or `app/`. New endpoints go in the owning feature's `api.js`, not in `shared/api/http.js`. Below, "`api/client.js`" means `shared/api/http.js`, and the `*Api` objects live in each feature's `api.js`.

## Commands

```bash
cd clientadmin
npm install
npm run dev        # Vite dev server (5174)
npm run lint       # ESLint guard (eslint.config.js)
npm run build      # production build → dist/
npm run preview    # serve the built dist/
```

There is **no test runner**. `npm run lint` is a guard, not a style guide: it fails only on mistakes `vite build` lets through and that crash at runtime — a name used but never defined (`no-undef`), a component never imported (`react/jsx-no-undef`), a hook called conditionally (`react-hooks/rules-of-hooks`). CI (`.github/workflows/ci-cd.yml`) runs lint + build on every pull request to `main` and again before each deploy.

### Backend dependency

`clientadmin` calls the **FBOS Identity service** (`/api/identity/v1/*`, :8001), the **Revenue service** (`/api/revenue/v1/*`, :8002) for customers and client services; its Vite proxy sends `/api/revenue` to `REVENUE_URL` (default `http://localhost:8002`, or `API_URL` when that is set, e.g. the gateway). It also calls the **Documents service** (`/api/documents/v1/*`, :8005) through `/api/documents` → `DOCUMENTS_URL` (default `http://localhost:8005`, or `API_URL`); it authenticates the same way, and checks a record's access by asking the record's own service (permissions `document.read`, `document.upload`, `document.share`, `document.category.manage`). Uploads go from the browser straight to ImageKit with signed fields (`features/documents/api.js`), so that one `fetch` bypasses `http.js`. Revenue has no sessions of its own: it forwards each request's `Authorization` and `X-Organization-Id` to identity's internal `/internal/authz/actor`, so the same token, org switching and per-user permissions (`revenue.client.*`, `revenue.client_service.*`, `revenue.lead.*` (incl. `revenue.lead.assign`), `revenue.opportunity.*`, `revenue.quotation.approve`, `revenue.contract.*`, `revenue.offering.*`, `revenue.activity.*`, `revenue.invoice.*` (incl. `revenue.invoice.write_off`), `revenue.payment.*`, `revenue.collection.*`, `revenue.tax.read` / `.manage`, `revenue.billing_schedule.read` / `.write`, `revenue.tds_receivable.read` / `.write`) apply, and its errors use the `{ detail: { code, message } }` shape. clientadmin also calls the **Management service** (`/api/management/v1/*`, :8007) for planning, the scorecard, budgets and capacity (`features/management`); its Vite proxy sends `/api/management` to `MANAGEMENT_URL` (default `http://localhost:8007`, or `API_URL` when set). It authenticates like revenue, with `management.*` permissions; the sensitive reads (`budget`, `cost`, `scenario`, `kpi_target`, `result`, `capacity`) are not in the member preset. Capacity is minutes on the API and hours on screen. Targets and budgets are approved in Control; Management picks the decision up when someone who holds `control.approval.read` opens the record, so a budget can read 'Waiting for approval' until then. Approved absences, recorded effort and revenue (issued invoices net of tax) come from People, Delivery and Revenue; when one can't be reached the response says so (`actuals_available: false`) and the page shows that instead of zero. clientadmin also calls the **Communication service** (`/api/communication/v1/*`, :8006) for the signed-in user's in-app notifications (`features/notifications`: sidebar bell + `/notifications` page); its Vite proxy sends `/api/communication` to `COMMUNICATION_URL` (default `http://localhost:8006`, or `API_URL` when set). It authenticates the same way as revenue (identity's `/internal/authz/actor`); the inbox is personal, not per organization, and each item carries the `organization_id` it is about. Notifications are raised by other services on communication's `/internal/notifications` (revenue does it for lead/customer assignment, quotation approval and won deals). The unread count is polled every 60 s while the tab is visible, with `api.get(..., { background: true })` so it doesn't move `TopProgress`. clientadmin also calls the **Delivery service** (`/api/delivery/v1/*`, :8003) for projects (the backend's "work units"), tasks, time, handovers and workflows (`features/delivery`); its Vite proxy sends `/api/delivery` to `DELIVERY_URL` (default `http://localhost:8003`, or `API_URL` when set). It authenticates like revenue, with permissions `delivery.work_unit.*`, `delivery.change_request.approve`, `delivery.task.*` (`read` also lets the assignee work their own task), `delivery.time_entry.read`, `delivery.handover.*`, `delivery.template.manage`, `delivery.workflow.*` and `delivery.task.request` (the member preset's one write: ask another team for work). A `delivery.task.read` or `delivery.work_unit.read` grant with *own records only* (the access editor's switch) limits the person to their own tasks (assigned to them, theirs to review, or created by them) and projects (they manage, are on the team of, or have a task in); anyone else's answers 404. Identity's `/internal/authz/actor` names such codes in `own_records_only`. Unit scopes apply only once an admin turns on the `team_visibility` setting (otherwise Delivery treats them as the whole company). Then a task or project read held within units shows those units' work plus the person's own, and everyone whose read is limited also sees their teams' unassigned tasks. Delivery asks identity's `/internal/authz/actor?with_units=true` for `unit_scopes` (the units each code covers) and `member_unit_ids` (the units the person belongs to); `services/views.py` is the one place that decides. "My work" (the Tasks page's first tab) adds "Your teams' queue" from `/tasks?unassigned=true&my_teams=true`, and the Queue's pool defaults to the same. Delivery stores only ids for people, units, customers and verticals and answers with `name: null`; pages name them with `features/delivery/useDeliveryNames.js`, which shares the other pages' cached lookups. Delivery settings (`GET`/`PATCH /settings`, `delivery.template.manage`, the panel on the Task types page) are each off until an admin turns them on. With `team_assignment_only` on, a task is assigned, taken from the queue or accepted from a handover only by someone who belongs to its team (identity's `/internal/people`: home unit at or below the team, or a current extra team member), else `ASSIGNEE_NOT_IN_UNIT`; `TEAM_MEMBERS_UNAVAILABLE` (503) when identity can't answer. Assign forms list people from `/assignable-people?unit_id=` (`useAssignablePeople` + `AssigneeOptions`), which task or handover managers may call without `identity.user.read`. Routing rules (`/routing-rules`, a panel on the Task types page) send a task type's or a discipline's work, optionally for one vertical, to a team; delivery picks the most specific active rule (type beats discipline, a vertical beats any vertical), and `/task-routing` answers it, so the new-task form fills in the team without working it out itself. With no rules nothing changes. A rule with `accepts_requests` lets anyone holding `delivery.task.request` ask that team for the work: `/requestable-types` lists what may be asked for (worked out by the same resolver), `POST /requests` creates the task unassigned in the team's queue (`source: 'request'`, the asker watches it), and `GET /requests` is "My requests" (`/requests` page). Assignment policies (`/assignment-policies`, read with `delivery.task.read`, set per unit with `delivery.template.manage`; a panel on the Task types page, `useAssignmentPolicies`) say how a team hands out work that reaches it unassigned (a new task without an assignee, a request, a handed-over task back in the queue, a follow-up whose person left): `queue` (the default, no row), `round_robin` or `least_busy`; delivery picks among identity's team members and leaves the task queued when it can't, and the task forms say what will happen. Delivery tells people about tasks through communication (assigned, ready for review, sent back, done or cancelled for whoever asked): an outbox row saved with each change, sent by a worker that runs only on the live server. With the `team_alerts` setting (third switch on the Task types page) it also warns about time limits close or missed, escalates to team heads (identity's `/internal/unit-heads`), and tells team heads about new requests and handovers. With the `working_hours` setting (fourth switch) time limits count working time on the team's calendar (identity's `/internal/work-calendars`: the team's own, else the nearest unit's above, else the company's; none = around the clock; holidays are off, a calendar's extra working days (`working_days`, e.g. a working Saturday) count with their own hours), and each clock says `working_hours: true`. Each task carries `custom_field_scope` (`{ unit_id, vertical_id }`: a project task takes the project's vertical, any other its team), which `useEffectiveTaskFields` uses. The Vite dev server proxies same-origin `/api/*` to it (the backend ships no CORS, so calls must be same-origin — and the portal's refresh cookie only works same-origin). The proxy target is the **`API_URL`** env var, default **`http://localhost:8001`** (identity directly). The API gateway on `:8000` is optional and usually not running in local dev; set `API_URL=http://localhost:8000` to route through it.

```bash
# PowerShell — override the proxy target
$env:API_URL = "http://localhost:8000"; npm run dev
```

The production `preview`/`dist` builds have **no proxy** — they must be served behind a reverse proxy that routes `/api/*` to the backend.

## Authentication

Signs in with `POST /auth/login` (users table). The *Organization* tab also sends `organization_code` (uppercased; the backend compares it exactly and answers `INVALID_CREDENTIALS` for a wrong code). Login may return `{ status: 'mfa_required', mfa_token }`, followed up with `/auth/mfa/verify`.
- Session: login sets an HttpOnly refresh cookie `fbos_rt` + readable CSRF cookie `fbos_csrf`. The access token stays **in memory only**.
- After a reload, or when an authed call returns 401, `refreshSession()` in `api/client.js` calls `/auth/token/refresh` with `X-CSRF-Token`, then replays the call once. **Concurrent callers share one in-flight refresh** — the backend revokes the whole session family when a refresh token is reused, so two parallel refreshes (e.g. StrictMode's double effect) would sign the user out.
- `AuthContext.establish()` accepts any authenticated user with an organization.
- Invited users have no password until they redeem the invitation token at `/accept-invitation?token=…`.

## Architecture

Plain-JS **Vite + React 18 + react-router-dom v6**. Data flow is a thin stack over `fetch`; there is no state-management library and no third-party data-fetching library.

### Reading data in clientadmin (`src/shared/api/useQuery.js`)

clientadmin reads through a small in-house cache instead of `useEffect` + `useState`:

- `useQuery(key, ({ signal }) => xApi.list(orgId, params, { signal }), { enabled, staleTime, keepPrevious })` → `{ data, error, loading, refreshing, fetching, reload, setData }`. Keys are arrays, by convention `[resource, orgId, ...params]` (singular resource for one record: `['invoice', orgId, id]`, plural for lists: `['invoices', orgId, { status, cursor }]`).
- Cached data shows at once; data older than `staleTime` (30 s) refetches in the background (`fetching`) while its rows stay usable. Identical keys share one request; a request nobody waits for any more is aborted (read endpoints in each `api.js` take an optional last `{ signal }`).
- `keepPrevious` keeps the last rows on screen while the next page / tab / filter loads (`refreshing`: dim them and disable paging), never across organizations.
- `useLookup` is the same with a 5-minute `staleTime`, for catalogs (owners, roles, units, offerings, providers, verticals, calendars). Pages sharing a key must share the fetcher's error semantics: let the request fail and treat `error` as "not available" in the page, rather than `.catch(() => null)` in one place only.
- After a write: `setData(saved)` for the record on screen and `invalidate([resource, orgId])` for the lists it appears in (create pages invalidate their list before navigating). `prefetch(key, fn)` warms a detail record on row hover. Signing out clears the cache.
- Mutation errors stay in the page's own `error` state, separate from the query's `error`.
- Lists page with `shared/components/Pager.jsx` (2026-12-11): `useNumberedPaging()` (`shared/api/usePaging.js`) when the API takes `page=` and answers `page.total` (users, audit log, organizations, customers, client services, invoices, payments, contracts, opportunities, projects, tasks, requests, handovers, expenses, investments, income, documents, notifications, assets; leads do it their own way); `useCursorPaging()` when it pages only by cursor (inventory, the Fixly backend): Previous / Next and "Page N"; `usePageSlice(rows)` for a list the page already holds whole. Put `page` / `limit` in the query key. A new growing list gets one of the three.
- Edit forms over a cached record use `useRecordForm(record, toForm)` (`shared/utils/`): saves diff against `toForm(base)` and send `base.version`, never the newer background copy, so they can't revert someone else's change.

Loading UI: `TableSkeleton` / `DetailSkeleton` / `PanelSkeleton` (`shared/components/Skeleton.jsx`, shown only after 200 ms), `.is-refreshing` on a panel whose rows are being replaced, `aria-busy={busy}` on submit buttons for a spinner, and one `TopProgress` bar for any request in flight (`shared/api/activity.js`). Pages are lazy routes (`app/pages.js` holds one import function per page; the sidebar preloads a section's pages on hover). GET requests are retried once on a network error / 429 / 503 / 504; writes never are.

### Sessions and token refresh (`src/shared/api/session.js`)

Configured at the top of `api/client.js`:

- Refresh: `POST /auth/token/refresh`
- Logout: `POST /auth/logout`
- Cookies: `fbos_rt` + `fbos_csrf`
- **Tokens:** the access token (15 min) is kept in memory only. The refresh token (30 days, rotated on every use) is an HttpOnly cookie. The readable CSRF cookie is copied into `X-CSRF-Token`.
- **Single flight:** concurrent refresh callers share one call.
- **Cross-tab coordination:** refreshes across tabs are serialized with the Web Locks API. The backend treats a replayed rotated token as theft and revokes the sign-in, so two tabs must never refresh at once. New tokens and logouts are broadcast over a `BroadcastChannel`.
- **Proactive refresh** happens at 80% of `expires_in`, and when a sleeping tab becomes visible again.

### The three layers to understand

1. **`src/shared/api/http.js`** — the single fetch wrapper and the only place network calls originate.
   - Reads the access token from `api/session.js` (`getAccessToken`). The `request()` helper attaches the `Authorization`, `X-Request-Id`, `Accept` and `X-Client-Type: browser` headers.
   - `parseErrorBody()` normalizes the **four distinct error shapes** the Identity backend emits into one `ApiError { status, code, title, retryable, fieldErrors, details }`:
     - RFC 7807 problem (`code` top-level, `detail` is a string, optional `meta`) — most domain/gateway errors
     - FastAPI 422 validation (`detail` is an array of `{loc, msg}`) → synthesized `VALIDATION_ERROR` with per-field issues
     - Auth token error (`detail` is an object `{code, message, status}`) — 401s from `get_current_user`
     - Raw `HTTPException` (`detail` is a plain string)
   - Network/connection failures become `ApiError` with `code: 'NETWORK_ERROR'`, `retryable: true`.
   - A 401 on an authenticated call triggers one refresh via `api/session.js` and replays the request (same headers, so the same Idempotency-Key). Only if the refresh fails is the session ended.

2. **`src/shared/api/errors.js`** — presentation of errors. `friendlyMessage(err)` maps backend `code` → human copy (the `FRIENDLY` catalog mirrors Identity's `exceptions.py`), falling back to the backend message. `getFieldErrors(err)` turns `fieldErrors` into a `{ field: issue }` map for inline form errors; `isRetryable(err)` gates a "Retry" affordance.

3. **`src/features/auth/AuthContext.jsx`** — session lifecycle.
   - Holds no token itself. On load it calls `authApi.restore()` (a refresh using the HttpOnly cookie) and then `/auth/me`.
   - Subscribes to `onSessionChange` so a sign-out anywhere (this tab, another tab, or a dead refresh token) clears `user`; `App.jsx`'s `RequireAuth` route guard then redirects to `/login`.

### Routing

- **clientadmin** — `/login` (public; `?as=organization` preselects the tab), `/accept-invitation` (public); behind `RequireAuth` + `Layout`: `/overview`, `/organizations`, `/users`, `/roles`, `/org-units`, `/calendars`, `/customers`, `/sales`, `/billing`, `/delivery`, `/management`, `/documents`, etc. `/` redirects to the dashboard.
- Surface errors via `friendlyMessage`/`getFieldErrors` rather than showing raw `err.message`.
- clientadmin: read with `useQuery` / `useLookup` (not `useEffect` + `fetch` state), show a skeleton instead of `Loading…`, and add new pages to `app/pages.js` as lazy routes.
- The backend has no defaults for an organization's `base_currency`, `fiscal_year_start`, `timezone` — forms must always send them. Client `contact_email` and organization `email` are required.

## Instructions for future work

- **Follow the source layout above.** New code goes in `src/features/<feature>/` (`pages/`, `components/`, `api.js`, `utils.js`); only feature-agnostic code goes in `src/shared/`. A new page also needs its route in `app/App.jsx` (and, in clientadmin, an `ACCESS` rule, a `NAV_ITEMS` entry and a `<RequireAccess>` wrapper).
- **Imports:** use the `@/` alias (`@/shared/api/errors.js`), not long `../../` chains. `shared/` never imports from `features/` or `app/`; avoid feature-to-feature imports except `auth` and `organizations` (and `sales`/`billing` → `customers`: they reuse the customer form, customer list, owners and money helpers; `customers` never imports `sales`/`billing` except `CustomerDetail.jsx` importing `sales`' `ActivityTimeline` and `SUBJECTS` — verified cycle-free because `ActivityTimeline` imports only `auth`, `shared/`, `sales/` and never `customers` — and `sales` and `billing` link to each other by route only). Any feature may import `documents` (`DocumentPanel`, `DOCUMENT_SUBJECTS`) to attach files to its records; `documents` imports no other feature except `organizations`. Any feature may import `vault`'s `SecretList`, `SecretForm`, `SecretDrawer` and `invalidateVault` to show and manage scoped credentials on its records; `vault` imports only `auth` and `organizations` (and `shared/`). Any feature may import `management`'s `MeetingsPanel` and `MeetingPicker` to list, pick and schedule meetings linked to its records (`CustomerDetail.jsx`, `ProjectHome.jsx`, `ActivityTimeline.jsx`); both import only `auth`, `organizations`, `shared/` and `management`. Likewise any feature may import `tax`'s shared pieces (`useTaxCategories` / `useTaxEntries`, `TaxCategorySelect`, `TaxTotals` / `LineTaxes` / `TaxNotes`) to pick tax categories and show a document's taxes; `tax` imports no other feature except `auth`, `organizations` and `customers`. Any feature may import `verticals`' `useFormFields` and `CustomFieldsSection` / `CustomizeFormLink` to show a form's custom fields; `verticals/forms.js` may read other features' `api.js` and `utils.js` for the options of its rule inputs.
- **Imports:** use the `@/` alias (`@/shared/api/errors.js`), not long `../../` chains. `shared/` never imports from `features/` or `app/`; avoid feature-to-feature imports except `auth` and `organizations` (and `sales`/`billing`/`delivery` → `customers`: they reuse the customer form, customer list, owners and money helpers; `customers` never imports them, and `sales`, `billing` and `delivery` link to each other by route only). Any feature may import `verticals`' `useFormFields` and `CustomFieldsSection` / `CustomizeFormLink` to show a form's custom fields; `verticals/forms.js` may read other features' `api.js` and `utils.js` for the options of its rule inputs.
- **Network:** every endpoint is added to the owning feature's `api.js` using `api` from `@/shared/api/http.js`; never call `fetch` from a component.
- **Backend rules:** read `server/.agents/AGENT_DEV.md` for the general code-quality principles (early returns, meaningful names, keep external API shapes at the boundary, useful errors, focused diffs); they apply to the frontend too.
- **Permissions, every time:** any change to a backend service (`server/src/v1/*`) that adds or changes an endpoint also adds its permissions in the same piece of work, following `server/.agents/AGENT_PERMISSIONS.md`: authentication through Identity, `<service>.<entity>.<action>` codes in Identity's catalog, a guard on every route, tests. On this side, add the page or action's `ACCESS` rule (`features/auth/access.js`), the access editor's labels for new services and entities (`features/access/permissions.js`) and `FRIENDLY` copy for new error codes.
- **Keep the two apps in step:** `shared/api/session.js`, `errors.js` and `http.js` are near-identical copies; a fix in one usually belongs in the other.
- **Verification & Investigation Protocol:** Follow the Evidence-First Protocol (`.agents/skills/evidence-first-code-modification/SKILL.md` and root `AGENTS.md`): never guess or think first; inspect code and exact library/framework versions; read official version docs; search external references if undocumented; reason last; analyze cross-feature blast radius before editing; make defensive edits and verify with `npm run lint && npm run build`.
- **Verify** with `npm run lint && npm run build` in the app you changed (there is no test runner).
- **Git:** never add Claude as co-author or any attribution line to commits or PR descriptions.

## Task system plan and status (approved 2026-10-08)

A long-term plan for tasks across many teams and domains, built phase by phase. Each phase: backend PR (`server/`, repo growth-fbos) merged and deployed first, checked on the live server, then the frontend PR. Migrations are additive; anything that changes how work flows sits behind a per-company Delivery setting (Task types page), off by default.

**Decisions (the user's):**
1. "Domain" = the team (org unit) does the work; vertical + discipline decide which team (routing rules).
2. People with "own records only" task access still see their own teams' unassigned queue.
3. Managers assign only inside the task's team; across teams only by handover.
4. Workflows: built-in templates per discipline; each company may copy and edit them (versioned).
5. Separating the production database from dev is a go-live item, not a blocker (dev and live share the Hostinger databases today: a local run or migration changes live data).
6. Anyone may ask other teams for work their routing rules take requests for (`delivery.task.request`, in the member preset).
7. Task time limits (SLAs) stay in Delivery (working hours from Identity's calendars, alerts by Delivery's worker); Control's SLA module isn't used for tasks.
8. Escalation: assignee → team head (`org_units.head_user_id`) → the head of the unit above (levels without a head skipped).

**Phases:** 0 stabilise → A foundation → B people and scope → C visibility, "My work" → D routing, requests, assign policies → E notifications, time limits, escalation, recurring runner → F a workflow per task type (stage status categories, one status writer, one workflow per task) → G Revenue activity link, reports, domain packs → H optional skill/capacity assignment.

**Done and live:**
- Phases 0, A, B, C and D (routing rules, requests and My requests; assignment policies).
- E1: task notifications. An outbox plus a worker, which runs only on the live server via `docker-compose.aapanel.yml`.
- E2a: time-limit alerts, escalation and team-head notices (the `team_alerts` switch).
- E2b: time limits in working hours.
  - Identity: `GET /internal/work-calendars`.
  - Delivery: `services/work_calendar.py`, `services/calendars.py`, the `working_hours` switch.
  - Website: the fourth switch, and a working-time note on the badge.
- E3: the recurring-task runner.
  - `services/rrules.py`: RFC 5545 rules via `python-dateutil`, in the rule's time zone. `UNTIL` may be in UTC or local time; rules repeating more often than hourly are refused.
  - `services/recurring.py`, run by the worker each round: one task per occurrence from the rule's template, given out by the team's assignment policy.
  - Each occurrence is made once: `next_run_at` moves with `WHERE next_run_at = <old>`.
  - Missed occurrences: only the latest, if under a day old. Rules end when their series is over.
  - There's no screen for recurring rules yet (API only: `POST/GET /recurring-task-rules`).

**F1, workflows task types follow (2026-10-09):**
- A company links a task type to one of its published task workflows: `PUT /task-types/{id}/workflow`, a picker on the Task types page. The link is stored per company in `task_type_workflows`.
- Every stage needs a status category (`open`, `in_progress`, `in_review`, `done`, `cancelled`), and end stages must be done or cancelled. A type whose tasks record outcomes can't be linked yet.
- A new task of a linked type (requests and recurring tasks too) starts the workflow (`governs_status`). Its stage sets the task's status, and a stage owned by another team moves the task to that team's queue.
- The task moves by `GET/POST /tasks/{id}/transitions`:
  - the assignee or a task manager moves it on; out of a review stage, the reviewer does;
  - start, submit and review answer `WORKFLOW_GOVERNS_STATUS`;
  - cancelling the task or its workflow ends both.
- Workflows started by hand on a task leave its status alone, as before.
- Code: `services/task_workflows.py`; the status helpers are in `services/tasks.py`. Migration `e7c2a5d8f3b1`.
- The task's version moves whenever its workflow moves it (from any route) or a step waits for approval.
- Work sent back from review tells the assignee, with the step's note.
- Backend live (PRs #46, #47). The website part: steps on the task page (with a note when leaving review), the type picker (it warns that a built-in type affects every new task of it), the stage in task lists, and the workflow panel refreshing the task.

**F2, ready-made task workflows (2026-10-09):**
- `services/workflow_templates.py` holds six templates: bug fix, feature, creative deliverable, service ticket, field work order, and do-and-review.
- `GET /workflow/templates` lists them (`workflow.read`).
- `POST /workflow/templates/{code}/install` makes one the company's own task workflow, published as version 1 (`workflow.manage`).
- Every stage names its task status, so a type can follow a template as installed.
- Website: the "Task workflows" panel on the Task types page (installed workflows, which types follow them, templates to install).

**F3, the workflow builder (2026-10-09):**
- Backend: `GET /workflow/definitions/{code}/versions` and `GET .../versions/{n}`, so a version can be read back.
- Website: `/task-workflows/:code` (`WorkflowBuilder.jsx`, needs `delivery.workflow.manage`), reached from "Change it" or "Start a workflow" in the Task workflows panel.
- It edits each stage's name, kind, task status and team, and each step's name, from-stage, to-stage and approval. Anything it doesn't show (conditions, stage tasks, permissions) is kept as it was.
- Publishing creates and publishes the next version. Running tasks keep the version they started on.

**G1, finished sales tasks on Revenue's timelines (2026-10-09):**
- Delivery has a `revenue_activities` switch, the fifth one, off by default.
- With it on, a finished call, email or meeting about a lead, opportunity or contract goes on that record's activity timeline. Any other sales-discipline type goes on as a note. The task may finish by submit, by review, or by its workflow.
- It travels through the outbox to Revenue's `POST /internal/activities` (`REVENUE_SERVICE_URL`). An activity is never dropped as stale and is tried for longer; a 404 without an error code is retried.
- Revenue stores Delivery's `revenue.*` names as the timeline's `commercial.*`, records each task once (`source_type`/`source_id`), and keeps times in UTC.
- The timeline shows a "From a task" link. Revenue migration `a7d3c9e1f5b2`; Delivery migration `f1b6d4a8c2e7`.

**Project templates (2026-10-12):**
- `/project-templates` (list + new) and `/project-templates/:code` (`ProjectTemplateBuilder.jsx`), both behind `ACCESS.projectTemplates` (`delivery.template.manage` + `delivery.work_unit.read`). A template (`work_templates`) belongs to one company and makes one kind of project; its content is versioned (`work_template_versions.structure`: `{ phases, milestones, packages }`). Nothing creates templates except this screen (or the API).
- The builder edits phases, milestones, work packages and the template's workflow, and publishes them as the next version. The New project form offers active templates with a published version, and a project copies that version once (`_copy_template_structure`). Phase dates and milestone weights aren't shown and are carried over.
- A milestone's planned date: its fixed `planned_date`, else `offset_days` after the project starts (never after it is due), else the due date.
- `PATCH /templates/{code}` renames a template or retires it (`TEMPLATE_RETIRED` on create); publishing doesn't bring a retired one back. Templates have no vertical (2026-12-01): the company structure scopes projects.
- Work packages (`{ name, phase_seq, estimated_hours, owner_unit_id }` in the structure) are read back with `GET /work-units/{id}/work-packages` (`delivery.work_unit.read`), shown on the project's Milestones tab (`ProjectWorkPackages`). Values a project can't use are ignored on copy.
- **Templates v2 (2026-12-01, `../FBOS_PROJECT_TEMPLATE_PLAN.md`):** a template is kept by a team (`owning_unit`) and its versions are milestones → stages → tasks (`schema_version: 2`; rules in `features/delivery/templatePlan.js`, tested in `tests/templatePlan.test.mjs`; editor `TemplatePlanEditor`). Old-shape versions (phases/packages) still copy onto new projects. The head of a project's team (or its manager) sets it up at `/projects/:id/setup` (`ProjectSetup`, `ACCESS.setUpProjects` = `delivery.work_unit.install_template`): preview (`POST /work-units/{id}/template-installs/preview`), change people/dates/estimates/priority or skip tasks, install once (`POST .../template-installs`). Each milestone gets a board whose columns are its stages and whose cards are its tasks; the project's **Plan** tab (`ProjectPlan`, `GET /work-units/{id}/plan`) shows them, and cards move with `PUT /tasks/{id}/board-position` (stage only, never the status). A project handed over without a plan, or made from a v2 template, has `needs_setup` (banner on the project, badge and "Waiting for setup" filter on Projects, Needs you on home).
- Projects don't run workflows (2026-12-01, T1 of `../FBOS_PROJECT_TEMPLATE_PLAN.md`): templates and New project take none, and delivery refuses new `work.work_unit` workflows and runs (`PROJECT_WORKFLOWS_REMOVED`). Runs started before stay in the database, unseen. A project's plan will come from its template: milestones → stages (board columns) → tasks, installed by the receiving team head at handover.

**Next:** the rest of Phase G (reports, domain packs), or a team lead view.

**Open questions:** on the new-task form, should a project's own team beat a routing rule? Today the rule wins.

**Known gaps:** a due date set from a time limit isn't recalculated when the task is handed over to a team with another calendar, nor when the working-hours switch is turned on; the badge is.

## Custom fields per form (2026-10-12)

- `/custom-fields` lists every form; `/custom-fields/:form` (`FormFields.jsx`) edits that form's custom fields as one list, live as soon as it's saved. Vertical packs left the website (`/vertical-packs` redirects to `/verticals`, where verticals are kept); their backend routes and `identity.vertical_pack.*` codes stay unused for now, and the access editor hides those codes.
- A form's code is its record type (Identity's object type: `revenue.lead`, `work.work_unit`, `task.task`, …). `features/verticals/forms.js` lists the forms, whether their records keep values yet (`ready`; the others show as coming soon), and the inputs a field's rule may watch, under the names the form gives its values.
- Identity: `GET` / `PUT /field-definitions/forms/{object_type}` (`identity.field_definition.read`; saving needs `.publish` and `If-Match: "<revision>"`). A field has at most one rule: `vertical_ids` (kept only for records of those verticals) or `show_when: { input, values }`. It is stored as published field definitions, one for every vertical plus one per vertical a field names, so `GET /field-definitions?scoped=true` with `vertical_id` or `org_unit_id` answers what applies to a record. Keys a service already keeps in a record's `attributes` are refused (`FIELD_SCHEMA_INVALID`).
- `useFormFields(orgId, formCode, { verticalId, unitId, values })` gives a record form its fields (cached under `['record-fields', orgId, …]`, invalidated on save): the record's own vertical first, else its team. `shared/utils/customFields.js` holds the field types, reading stored lists (`fieldsFromDefinitions`, `isShown`) and values (`toAttributes`, `toFormValues`, `checkFields`, `formatFieldValue`); `shared/components/CustomFieldInputs.jsx` draws the inputs (task types' own fields too) and `CustomFieldValues.jsx` the saved values. `CustomFieldsSection` (features/verticals) wraps the inputs with a "Customize this form" link for `ACCESS.editFormFields`.
- Wired so far: New lead + the lead page's "More details" panel, New project + the project page (values and edit form), task forms (`useTaskFields` merges the type's fields with these, as `custom`), and the client service form. Leads, projects and tasks merge the `attributes` an update sends (`changedAttributes`: changed values, `null` for an emptied one); a client service replaces them all on each save (`replacedAttributes`: stored plus the form's).

## Tax and billing (revenue finance, 2026-10-09)

- Nothing tax-specific is hardcoded in the console either: rates, categories, states, TDS sections and number formats come from revenue's dated tax configuration (`/tax/config-entries`), read with `useTaxEntries(orgId, kind)` (entries in effect today). Never add a GST rate, state code or "18%" default to a form; use `TaxCategorySelect` (blank = the default category).
- Documents show taxes from their generic `totals.taxes[]` and `lines[].taxes[]` (`TaxTotals`, `LineTaxes`); the older `cgst/sgst/igst` fields are kept by the backend only for compatibility. `withholding[]` + `net_receivable` are the TDS the customer may keep and the cash to expect; `tax_notes` must be shown (export under LUT, reverse charge).
- Revenue errors carry facts in `detail.meta` (lint problems, a passed deadline, whether an override is allowed): read them with `errorMeta(err)` (`features/tax/utils.js`). `FRIENDLY` entries may be functions of the error.
- **Letterhead** (2026-12-13, Tax setup → Letterhead tab, `features/tax/components/Letterhead.jsx`, rules in `tax/letterhead.js`, `tests/letterhead.test.mjs`): each company uploads a top and a bottom image (PNG/JPEG, ≤ 2 MB) through revenue `GET /letterhead`, `GET|PUT|DELETE /letterhead/{header|footer}` (`revenue.tax.read` / `.manage`; body `{ content_base64 }`, a data URL is accepted). Revenue trims fully transparent borders and draws them across the text width on every page of proposal, quotation and proforma PDFs (`services/pdf_render.py`); PDFs already sent keep theirs. Revenue migration `a7c1d2e3f4b5`.
- Contracts are billed from their billing schedule (`/billing-schedules`, "Ready to bill"); the new-invoice form is for extra charges. Payments record TDS per invoice (`AllocationEditor` rows `{ cash, tds }`), never per payment.

**Testing the backend without touching the shared database:** run each service's tests in an offline container, e.g. `MSYS_NO_PATHCONV=1 docker run --rm --network none -v "D:/Fillip/Fbos_frontend/server/src/v1/03_delivery:/app" -w /app server-delivery python -m pytest -q -p no:cacheprovider tests`. Check migrations the same way against `DATABASE_URL=sqlite+aiosqlite:////tmp/m.db`: `alembic upgrade head`, `downgrade -1`, `upgrade head`, `alembic check`. Never print `.env` values or unfiltered `docker compose config`, which shows database passwords.

## Inventory (Fixly v2, 2026-10-21)

- clientadmin calls the **Inventory service** (`/api/inventory/v1/*`): the Fixly backend (Node, `fixly/fixly_backend`, :3000), not a Python service. The Vite proxy sends `/api/inventory` to `INVENTORY_URL` (default `http://localhost:3000`, or `API_URL`); the gateway routes it with `INVENTORY_SERVICE_URL`.
- It authenticates like Revenue (Identity's `/internal/authz/actor?with_units=true`) and answers only for the operator's organization (`FBOS_ORGANIZATION_ID` on the backend); any other organization gets `ORGANIZATION_NOT_SERVED`. Errors use `{ detail: { code, message, status, meta } }`, lists are cursor pages (`page.total` on registers), JSON is snake_case, dates are full ISO timestamps (use `formatDay` from `features/inventory/utils.js`).
- Permissions: `inventory.device.read|write`, `inventory.setup.manage`, `inventory.catalog.read|write`, `inventory.cost.read`, `inventory.purchase_order.read|write|approve`, `inventory.goods_receipt.write`, `inventory.stock_transfer.read|write|approve|dispatch|receive`, `inventory.warranty.read|write`, `inventory.issue.read|write|assign`, `inventory.replacement.write|approve`, `inventory.repair_order.read|write|approve`, `inventory.disposal.read|write|approve`, `inventory.maintenance_plan.read|write`, `inventory.report.read`. Cost, PO, repair, disposal and report reads are in Identity's `SENSITIVE_READ_CODES`. Prices are left out of answers without `inventory.cost.read`.
- Customer staff are `client_user`s with grants scoped to their site's org unit; the service shows them only that site. A `client_user` with an organization-wide grant sees nothing (fail closed).
- `features/inventory`: Devices + device page (timeline, installations, issues, warranty, documents; install, raise issue, send for repair, retire, dispose), Stock, Transfers, Purchasing (POs, goods receipt with serials, models & vendors), Device issues, Repairs, Disposals, Inventory reports. Documents attach to `inventory.device` (`DOCUMENT_SUBJECTS.device`).
- Each page sits behind `inventoryPageOn(key)` (`features/inventory/flags.js`, keys `devices`, `stock`, `transfers`, `purchasing`, `service`, `reports`): `VITE_INVENTORY_PAGES` is a comma list or `all`; dev builds show all, production builds none until it is set.
- Goods receipts, transfer dispatch and repair dispatch send an `Idempotency-Key` (one per user action); state changes send `If-Match` with the record's `version`.

## People: posts, approvals and access from the job (2026-11-02)

- clientadmin's People screens (`features/people`) call the People service (`/api/people/v1`). A person holds one **primary post** and may hold more (concurrent, additional charge, acting); every change to posts is a role change that others approve, so there is no direct "edit post" call.
- **Employee page:** a `posts` tab (`PostsTab`: table of the jobs, earlier versions on request, Change / Make primary / End / Add a post, each opening the Change role form already filled in) and an **Access** panel on the overview (`IdentitySyncPanel`: in sync / update waiting / not accepted / differs, what differs, "Send again"). Lists show "+N more" from `extra_post_count`.
- **Change role form** (`RoleChangeDialog`): what to do (change a post, add one, end one, make one primary), which post, and a live preview from `POST /workers/{id}/role-change-previews` (debounced; saves nothing): the approval route (`ApprovalRoute`) and the access roles it adds or removes (`AccessImpact`). A pending change on the list carries its own `steps` / `awaiting_step` / `access_impact`, so approvers see title, pay and access together.
- **Approvals** page (`/people/approvals`, `RoleChangeSetup`): standing approvers (HR head, finance; `people.role_change.manage`) and the signed-in approver's own delegations. Access comes from the Identity roles a **post** lists (`role_codes`): the Change role form has a role picker (`RolePicker`, options from `GET /role-options`) for people with a login, their title is the names of those roles, and an approved change moves the access on its effective date. A role the requester could not grant under Users adds an **Access approver** step (`access_admin`; without one, `ACCESS_APPROVER_MISSING`). Roles from People show as locked in the Users access editor (`source: "people"`). `python adopt_roles.py` (People service) is the one-off that makes today's hand-granted roles People's. People are named through Identity's user list (`useUserNames`), so without `identity.user.read` the pickers say so.
- **Org chart** (`/people/org-chart`): primary managers are solid lines, managers of other posts are dashed; built from `GET /org-chart` (everyone who has not left, up to 2000).
- **Users and employees** (`/users`, one sidebar item; the one exception to "features don't import features": `users` uses `people`'s `api.js`, `EmployeeDirectory`, `EmployeeDetail`, `ImportFromUsersModal` and `MakeEmployeeDialog`). The list has an Employee column (`GET /workers?user_id=…&user_id=…`, one page of users) and a "Employees without a login" tab (`EmployeeDirectory embedded hasLogin={false}`, `GET /workers?has_login=false`), plus "Make employees" (the bulk import). A user's page has an **Account** tab (profile, access, sessions) and an **Employee** tab (`EmployeeDetail embedded`, or "Make employee" for an active user of type Employee: `POST /workers/import-from-users` with one user). `/people/employees/:id` sends a person with a login to `/users/{user_id}?tab=employee` when the viewer may read users; `/users` sends someone who can read only employees to `/people/employees`. Name, phone, employee code, department and manager of an employee are edited in the Employee tab. **One place for access (2026-11-05):** an employee's roles come from their posts (`PostsTab` shows what each post "Gives") and change only with an approved role change; the Account tab's Access lists them as "From their job" with a **Change role** button (`?tab=employee&change=role` opens the form). Access given there by hand is **extra access**: Identity (`managed_by_people` on the user, `EXTRA_ACCESS_NEEDS_END_DATE`) requires an end date within `EXTRA_ACCESS_MAX_DAYS` (90) on whatever an edit adds or changes; `withExtraAccessEnd` (`features/access/permissions.js`) sets it from the form's "Extra access ends on". The access editor now keeps existing end dates (`valid_to`) when saving.
- Error copy for the new codes (`POST_*`, `NOT_AN_APPROVER`, ...) is in `shared/api/errors.js`; the page rules are `ACCESS.roleChangeSetup`, `manageRoleChangeSetup`, `mapAccessRoles`.
- **Seats and FTE:** a seat can be shared; the Change role form lists each seat with how much FTE is free, and a full one can be picked only when finance approvers exist (the route then gets the Finance step). `/people/post-report` (`PostsReport`) shows posts and FTE by department from `GET /reports/posts`. Payslips carry `post_allowance_pay` / `post_allowance_lines`; no screen shows payslips yet.

## Home overview (2026-11-02)

- `/` shows `features/dashboard/components/Overview.jsx` (both home variants) above the map of places the user can open: headline numbers, a lead-to-cash flow, and chart cards for sales, money, work and people, with one period filter (3 / 6 / 12 months) and the company switcher.
- Each part reads one summary endpoint and is requested only when the user holds that list's read permission (`ACCESS.leads`, `.opportunities`, `.contracts`, `.invoices`, `.payments`, `.tasks`, `.projects`, `.people`, `.capacity`); the backend computes the numbers over what the matching list would show. Endpoints (`dashboard/api.js` → `overviewApi`): revenue `GET /leads/summary`, `/opportunities/summary`, `/contracts/summary`, `/invoices/summary`, `/payments/summary` (`?months=`); delivery `GET /tasks/stats` (`?weeks=&done_within_days=`, honours the task filters, team scopes and "own records only") and `/work-units/stats`; people `GET /workers/summary` (`attendance_today` / `leave` are null without attendance / leave-approval access); management `GET /utilization`. No new permission codes.
- People are named through `useDeliveryNames` (the one feature import the dashboard makes besides auth and organizations); without `identity.user.read` lists number them ("Person 1") and say why.
- Charts: `shared/components/Charts.jsx` (no library) — `ChartCard` (chart / table toggle, tooltip), `BarList`, `SegmentedBar`, `StackedRows`, `ColumnChart`, `LineChart`, `Ring`. Palettes there were checked with the dataviz validator on the white panel surface; every card has a table view because three categorical colors are under 3:1 contrast. Status colors (good / warning / critical) are only for states such as project health, always with an icon and a label.

## Insights (2026-11-02)

- `/insights` (`features/insights/pages/Insights.jsx`, sidebar Overview, `ACCESS.insights`): one scoreboard row per **branch, department, team or person** (switch) — people, open work by stage, done in the period, late, project completion, budget spent vs approved, KPI achievement, hours — then charts: budget by unit (approved vs spent), where the budget goes (category, month), project completion by unit and the running projects, hours by unit (billable vs not), work finished, KPIs by unit and the results furthest from target, and week by week.
- The same numbers sit on each record's own page: **unit** (`OrgUnitDetail`: `UnitInsights`, the unit and everything under it, plus its child units side by side and who does its tasks), **person** (`UserDetail` "Insights" tab: `PersonInsights` — their tasks, hours, the projects they run, their KPIs), **project** (`ProjectDetail` "Insights" tab: `ProjectInsights` — tasks by stage, who works on it with hours, hours per week). All in `features/insights/panels.jsx`; the one feature these pages import besides auth and organizations.
- Data (`features/insights/api.js`, `data.js`): delivery `GET /tasks/stats` (its `units` per owning team; `assignee` / `owning_unit_id` / `work_unit_id` filters), `GET /work-units/stats` (`units`, `running_projects`), `GET /time-entries/summary` (`delivery.time_entry.read`, `ACCESS.timeSummary`; `user_id` / `unit_id` / `work_unit_id`), management `GET /budgets/summary` (`management.budget.read`; the fiscal year today falls in) and `GET /kpi-results` for the quarter covering today (`ACCESS.kpiResults`), people `GET /workers/summary` (`by_unit`), and identity's unit list. Each part is asked for only when the user may read it.
- Roll-up: services report per unit they store (a task's owning team, a budget's scope unit, a worker's unit, a KPI target's unit); `unitTree` + `rollupByLevel` add them up to the chosen level through `parent_id` (`unit_type` branch / department / team), and rows under no unit of that level show as "Not in any …". Budgets exist per unit only (no per-person budget); company-wide budgets are counted in the totals and named as left out of the per-unit chart. KPI groups average `achievement_pct`, rated with the scorecard's thresholds (green from 90%, amber from 70%).

- Layout (2026-11-02): dashboards are sections of rows (`shared/components/DashboardGrid.jsx`: `Section`, `Row spans={[7, 5]}`), not a free grid. A row is 12 columns; its cards stretch to one height and their charts (`height="fill"`) and lists (`BarList fill`, `.fill` lists) take that height, so cards never leave gaps; a row left with one card (no permission for the other) gives it the full width. Pair cards of the same kind (breakdown with breakdown, trend with trend). The home page's places are one "Go to" directory in balanced columns.

## Brand (2026-11-02)

- The console uses the Fillip Technologies brand from the company website (`fillip-technologies-v2`, `src/app/globals.css`): primary `#0242a2`, accent `#38bdf8`, enterprise navy `#081C2E` (sidebar, top bar, sign-in panel), slate text (`#0f172a` / `#64748b`), surfaces `#f8fafc` / white, borders `#e2e8f0`, focus ring `#0f6fff`, and the primary → accent gradient. Tokens live at the top of `clientadmin/src/app/styles.css` (`--brand`, `--sky`, `--night`, ...).
- Type: Geist (bold, tight headlines like the website) and Geist Mono for ids and money, self-hosted via `@fontsource-variable/geist` and `geist-mono`.
- Logos in `src/assets/brand/`: `fillip-mark.png` (the F mark: sidebar / top bar, and `public/favicon.png`), `fillip-logo.png` (colour, for light backgrounds), `fillip-logo-white.png` (sign-in panel). Chart colours stay the validated data palette in `Charts.jsx` (not the brand blue, which is too dark for a series colour).

## One product, connected flows (2026-11-03)

People should feel one system, not the 11 services behind it: navigation, words and search follow the work, never the backend.

- **Sidebar by job** (`app/navigation.jsx` `SECTIONS`): Home · My work · Sell · Deliver · Bill & collect · People · Plan & measure · Assets & inventory · Settings. Setup pages (offerings, tax setup, task types, templates, calendars, roles, custom fields, …) live in **Settings**, folded by default (`defaultCollapsed`); sections' open/folded state is `localStorage` `fbos_nav_sections`. A new page needs a `DESCRIPTIONS` entry (one plain sentence: what it is for), shown as the sidebar tooltip, in the command palette, the home directory, the guide and the page intro.
- **Page intro** (`app/layout/PageIntro.jsx`): on a section's list page, its description and, when the page is a step of one of `FLOWS` (enquiry → payment, hire → exit, plan → review, buy → retire), the flow as clickable steps. Folded per page with ×, brought back by the `?` next to the breadcrumb or "Show page tips again" on `/guide`. The breadcrumb's middle crumb links back to the list on detail and new pages; `BELONGS_UNDER` names the entry for pages without one (a quotation is under Opportunities).
- **`/guide`** (`features/dashboard/pages/Guide.jsx`): how FBOS fits together — the flows the person takes part in, every area they may open with what it is for, and how to get around. Home shows a first-run `WelcomeCard` (dismissed for good: `fbos_welcome_done`) and **Needs you** (`NeedsYou.jsx`): overdue / due-today tasks, quotations to approve (`GET /quotations?status=pending_approval`), payment terms ready to bill, overdue money, pending role changes and leave — each only with its permission, a failed source left out.
- **New menu** (top bar, `NewMenu.jsx`) and the palette's Create group come from `CREATE_ACTIONS` in `navigation.jsx`.
- **One search box**: the command palette searches pages and records together (`features/search`: `useRecordSearch` asks revenue `GET /search?q=` — customers, leads, opportunities, quotations, contracts, invoices, payments, each with its own read permission — delivery `work-units?q=` / `tasks?q=`, identity `users?q=` or people `workers?search=`, in parallel, and groups hits by kind of record).
- **Sale journey** (`features/journey`): `JourneyPath` on the lead, opportunity, quotation, contract, invoice and project pages draws the sale as a path (enquiry → opportunity → quote → contract → delivery → invoice → paid; done / here / next / lost / not shown) with each step linking to its record and one "Next step" with its button (start the project, bill the schedule, record the payment…), offered only when the person may do it. Data: revenue `GET /{leads|opportunities|quotations|contracts|invoices}/{id}/journey` (each guarded by that record's read permission; stages the caller can't read come back in `hidden`) and delivery `GET /work-units?contract_id=`. Rules are pure functions in `journey/utils.js` (tested in `tests/journey.test.mjs`). `CustomerRecords` puts a customer's opportunities, contracts, projects, invoices and payments on the customer's page.
- **Imports:** any feature may import `journey` (`JourneyPath`, `CustomerRecords`) and `app/` may import `search`; both import nothing but `auth`, `organizations` and `shared/`. That is how sales, billing, delivery and customers show each other's records while still linking by route only.
- **Words:** one name per thing, as the sidebar says it (an *opportunity*, never also a "deal"). Errors never name a service: unknown `*_UNAVAILABLE` codes and 502/503/504 read "FBOS is busy right now…", and the network error names ports only in dev builds (both apps' `errors.js`).

## CEO Command Center (2026-11-03)

- `/ceo` (`features/ceo/pages/CommandCenter.jsx`, sidebar Home, `ACCESS.ceoDashboard`) reads one gateway screen, `GET /api/bff/v1/screens/ceo?from=&to=` (`ceoApi.screen`; Vite proxies `/api/bff` to `GATEWAY_URL`, default `http://localhost:8000`). A client admin's screen adds up every active company of the client; anyone else's covers their own organization only (Identity's rule).
- Permissions, in no preset but admin (the administrator grants them): `insight.ceo_dashboard.read` (open the page) and `insight.ceo_dashboard.financials` (payroll, expenses, profit, budgets, purchase money; without it the gateway leaves them out). Each card also needs its service's company-wide code: `revenue.summary.read`, `delivery.summary.read`, `people.summary.read`, `management.summary.read`, `assets.summary.read`, `finance.summary.read` (all in `SENSITIVE_READ_CODES`), and `inventory.report.read` for procurement and the field team.
- Every section carries `available` and `reason` (`no_access` / `unavailable` / `not_set_up`); a card that isn't available says why instead of showing zero. Expenses add up payroll + project cost entries + committed purchase orders + asset costs + Finance's operating expenses (`complete: true` when all five could be read); each is recorded in one place only.
- Finance (B3, 2026-11-03): the **Finance service** (`/api/finance/v1`, :8011; Vite proxies `/api/finance` to `FINANCE_URL`) holds operating expenses (rent, travel, marketing…; approved ones count, before tax, with an optional per-company approval threshold), investments and income outside sales. Codes: `finance.expense.read|write|approve`, `finance.investment.read|write` (income entries too), `finance.setup.manage` (categories, threshold), `finance.summary.read`; the three reads are in `SENSITIVE_READ_CODES`. The Command Center shows its `finance` section (operating expenses by category, other income, investments) and `alerts.expenses_awaiting_approval`. Documents attach to `finance.expense` and `finance.investment`.
- Finance screens (`features/finance`, sidebar section "Spend & invest"): `/expenses` (filters, approval tabs; `?new=1` opens the form, used by the New menu) and `/expenses/:id` (approve / reject for `finance.expense.approve` unless the viewer recorded it, mark paid, edit, delete, bills via `DocumentPanel`); `/investments` (investments and an "Other income" tab) and `/investments/:id` (value, income against it, documents); `/finance-setup` in Settings (approval limit, currency, categories). Rules `ACCESS.expenses`, `manageExpenses`, `approveExpenses`, `investments`, `manageInvestments`, `financeSetupPage`, `financeSetup`. The expense form links a department (`org-units`' `orgUnitsApi`, as Assets does) and a project (delivery's work units under the shared `['projects', orgId, 'options']` key; hidden without project access), and says what is recorded elsewhere so nothing is counted twice.
- B2 fields behind the cards: a company's **relationship** (own / associate / investment, organization form), a customer's **country** (address; the tax profile's country wins, as in tax), an offering's **product line** (offering form and list), a project's **associate doing the work** (`partner_organization_id`, new and edit project; options from `useActiveOrg().orgs`), where a day was worked (**work_location**, attendance form) and the **freelancer** employment type. What a project pays its associate is a `subcontract` cost entry.
- Snapshots (B4, 2026-11-03): the screen's `trend` (12 months to the period's end: revenue, and with financials expenses and profit; `complete` per month, `through` = last snapshotted day) and the `previous` of receivables, pipeline, clients, running projects and headcount come from Insight's nightly snapshots (`GET /api/insight/v1/metric-snapshots`, `insight.ceo_dashboard.read`, money also `.financials`). `TrendCard` shows them and falls back to `revenue.by_month` (live, the period only) until snapshots exist. Insight now authenticates through Identity: `insight.audit.read`, `insight.analytics.read` (sensitive) and `insight.report.run`.
- Plan and decisions: `server/docs/ceo-command-center-plan.md`.
- Design gaps (2026-11-12, `server/docs/ceo-design-gaps-plan.md`): breakdowns with a `previous` show it in the table and how each bar moved (`BucketCard`); AMC revenue against the previous period; `ProductsCard` (hardware units, top products — revenue only with financials), `BusinessSegmentCard` (`revenue.by_business_segment`, names in `businessSegmentLabel`), `ProjectsByStateCard` (`revenue.projects_by_state`), `FreelancersCard` (`people.freelancer_details`); income `investment_in_companies`; the procurement card's budget (`procurement.budget`, financials); the field card's visits today and technicians' attendance (`field.visits_today`, `field.technicians_today`, falling back to everyone's attendance until the inventory service gives them). Each new part is its own small section with `available` / `reason`.

## Lead ownership and calls (sales workflow phase 1, 2026-11-12)

Plan: `../LEAD_WORKFLOW_PLAN.md` (one level above both repos). Phase 1 of 4.

- **Sales outreach by** is the lead's `owner` (still `owner_user_id` on the API). A lead may be **unclaimed** (`owner: null`): website enquiries always arrive that way, and the New lead form defaults to the person adding it.
- Status and owner change only through actions, never `PATCH /leads/{id}` (it takes `score` and `attributes`, and refuses anything else with 422). Each action writes `lead_events`, read with `GET /leads/{id}/events` (`LeadHistory`).
  - `POST /claim`: first wins, else `LEAD_ALREADY_CLAIMED`.
  - `POST /transfer { to_user_id | null, reason }`.
  - `POST /calls`: summary required; requirements, expectations, next action and follow-up date optional. The first call moves new → contacted, and the latest call's date becomes `next_follow_up_on`.
  - `POST /qualify`: the old Convert form (`QualifyLead`), value optional. Needs a call first (`LEAD_CALL_REQUIRED`). It makes the prospect and the opportunity, and the lead becomes **qualified**.
  - `POST /disqualify`: also marks a qualified lead's open opportunity lost.
  - `POST /reopen`: only leads never qualified (`LEAD_REOPEN_NOT_ALLOWED`).
  - Accepting a quotation converts the lead (`converted_at`, `converted_by_user_id`).
- Who may do what:
  - `revenue.lead.write` claims leads and works the ones the person handles.
  - `revenue.lead.assign` (`ACCESS.assignLeads`, sales managers) works and hands on any lead.
  - Anyone else gets `NOT_LEAD_OWNER`. An unclaimed lead may be disqualified by anyone with write.
  - Leads go only to people Identity says hold `revenue.lead.write`: `GET /leads/assignable-people` (needs only lead read). `useLeadPeople` uses it to name people without `identity.user.read`.
- Leads list:
  - tabs Unclaimed / Mine / Follow-ups due / All (`?tab=`), with the filters `unclaimed=true`, `owner_user_id` and `follow_up_due=YYYY-MM-DD`;
  - a Claim button per unclaimed row;
  - numbered pages (`Pager`, `shared/components/Pager.jsx`): `GET /leads?page=&limit=` answers `page.total` (cursor paging still works for other callers), 25 / 50 / 100 per page;
  - bulk assign (2026-12-11, `ACCESS.assignLeads` only): a checkbox on each unclaimed open row, kept across pages; a bar pinned to the bottom gives the ticked leads to one person with an optional reason: `POST /leads/assignments { lead_ids (≤100), to_user_id, reason? }`, all or nothing (`LEADS_NOT_ASSIGNABLE` names the others in `meta.leads`, which the page unticks). Each lead gets the same history entry and call task as a single transfer; the person gets one notification.
- Home "Needs you" shows unclaimed leads and the person's follow-ups due.
- The journey shows a qualified lead that has an opportunity as done.
- One-off for old leads whose owner id matches nobody: `python unclaim_unknown_owners.py` in revenue. It only reports by default; `--apply` changes the leads.

## Proposals, quotations from them, projects across departments (sales workflow phases 2–4)

- **Proposals** (`proposalsApi`, `ProposalsSection`, used on both the opportunity page's Proposal tab and a qualified lead's page, which is the salesperson's workspace):
  - one open per opportunity (`PROPOSAL_ALREADY_OPEN`); a draft starts with the requirements from the lead's calls;
  - draft → sent → under discussion → accepted / rejected. Only a draft is edited (`PROPOSAL_FROZEN`). Revising makes the next version as a draft; the old one shows "Replaced by vN";
  - services come from the catalog (`QuotationItemsEditor forProposal`, no discount); the total is before tax;
  - `GET /proposals/{id}/pdf` and `GET /quotations/{id}/pdf` return the PDF (`api.getBlob`, `PdfButton`): a "Draft" preview, or once sent, the copy the customer got, stored in documents (`revenue.proposal`, `revenue.quotation`);
  - emailing attaches the PDF first (`CustomerEmailForm` `note` / `excludeIds`); the history keeps the message, sender, PDF version and message id.
- **Two ways to make a proposal (2026-12-13):** **Write proposal** (`source: 'online'`, FBOS draws the PDF) or **Upload proposal file** (`source: 'uploaded'`: the team's own PDF or Word file is what the customer gets). An uploaded draft's file is uploaded to the proposal (`uploadDocument`, `DOCUMENT_SUBJECTS.proposal`) and then set with `PUT /proposals/{id}/file { document_id }` (`DELETE` clears it; draft and uploaded only: `PROPOSAL_FROZEN`, `PROPOSAL_NOT_UPLOADED`, `PROPOSAL_FILE_TYPE_NOT_ALLOWED`). It still carries services and prices (the Editor hides Scope and Timeline): they value the opportunity and become the quotation's lines, so sending needs the file and at least one service (`PROPOSAL_FILE_REQUIRED`, `PROPOSAL_SERVICES_REQUIRED`). A draft switches either way with `PATCH { source }`. `GET /proposals/{id}/pdf` returns the file itself (a PDF opens, a Word file downloads: `PdfButton fileName`); sending freezes the file's version in `pdf_document_id` / `pdf_version_no`. Revising carries the file and extra files; a written proposal's old PDF stays behind. Both kinds show a **Proposal files** `DocumentPanel` for extra files, which the email form offers (none ticked by default). Rules in `sales/utils.js` (`proposalDraftGap`, `proposalFileType`, `proposalSentFileIds`, `tests/proposal_files.test.mjs`).
- **A sale from a lead is quoted from its accepted proposal** (`PROPOSAL_REQUIRED` otherwise; deals that already have quotations carry on). `POST /proposals/{id}/quotation` makes the draft quotation with the proposal's lines.
- **Quotations have one Send**: a draft with a discount over 20% goes for approval instead (`needsDiscountApproval`, "Send for approval"); emailing such a draft is refused (`QUOTATION_APPROVAL_REQUIRED`). `changes_requested` reads "Under discussion", `superseded` "Replaced".
- **The opportunity's stage isn't edited by hand**: it follows the proposal and quotations. The deal stepper and the journey path have a Proposal step (`journey.proposals`).
- **Start the project** (opportunity next step, after the quotation is accepted): `/projects/new?customer&name&opportunity&deal&contract&quotation&proposal`. The form adds workstream rows (team, manager, vertical, template). Afterwards the proposal's and quotation's documents are linked to the project with `POST /document-link-copies`.
- **Workstreams**: `GET /work-units?top_level=true` for the projects list, `?parent_id=` for a project's workstreams (Workstreams tab, `/projects/new?parent=`). Responses carry `parent` and `workstream_count`. `progress_pct` is now done tasks over tasks, a project's including its workstreams'.
- Salespeople who start projects need `delivery.work_unit.write` in their role (an access-editor change, not code).

## Calls linked to tasks, personal tasks (2026-11-19)

Plan: `../TASK_ACTIVITY_PLAN.md`.

- **Every activity** (call, meeting, email, WhatsApp, site visit, note) on a lead, opportunity or contract is linked to a task: the lead's **Log a call** (`LogCall`, `POST /leads/{id}/calls`) and the timeline's **+ Log activity** (`ActivityTimeline`, `POST /activities`, now with Next action / Follow up on) share `ActivityTaskChoice`, sent as `task: { mode, task_id, follow_up }`:
  - `record` (default when the person may add tasks): delivery records it as a done task of theirs about the record, with no team: a Call, Email or Meeting task, else the general Task type (unless the company has a type coded `whatsapp`, `site_visit` or `note`);
  - `complete`: finishes one of their open tasks about the record (`activitiesApi.tasks(orgId, subjectType, id, { assignee: 'me', status })`; `TASK_SUBJECTS` maps `commercial.*` to delivery's `revenue.*`);
  - `none`: no task.
  - With a follow-up date, "Add a follow-up task" (ticked) adds an open task due that day, titled with the next action.
  - Revenue asks delivery (`/internal/tasks`, as the user) before saving the call; a refusal saves nothing (`TASK_NOT_ABOUT_RECORD`, `TASK_NEEDS_REVIEW`, `NOT_ASSIGNEE`, `DELIVERY_SERVICE_UNAVAILABLE`). The call's activity names its task as `source`.
- Lead, opportunity (Activity tab) and contract pages have a **Tasks** section (`RecordTasks`, `ACCESS.tasks`): the tasks about the record, open first; on a lead, "+ Add task".
- **Personal tasks:** a task with no team is its creator's own (assigned to them). Everyone holds `delivery.task.personal` and own-records `delivery.task.read` without any grant (Identity's `EVERYONE_HOLDS`, added in `load_grants` unless the person has a grant of that code), so anyone signed in adds, edits, cancels, starts and hands in their own. **+ Task for me** (Tasks page, New menu) opens `/tasks/new?personal=1`; "+ New task" and the New menu's Task are for `ACCESS.manageTasks`. The form's Team offers "Just for me (no team)" (the only choice without task write); task lists have **Personal only** (`?personal=true`).
- **A personal task's reviewer:** optional, chosen on the New task form or when handing it in (`SubmitForm`, `reviewer_user_id`), from `GET /task-reviewers` (everyone active but you, `useTaskReviewers`). A kind that goes for review needs one (`REVIEWER_REQUIRED`); a personal task with a reviewer goes for review even if its kind doesn't. Not yourself (`REVIEWER_NOT_ALLOWED`). The reviewer is told, sees it with their own-records read, and passes it or sends it back. Team tasks keep their reviewer from Assign.


## Project boards: work divided into modules (2026-11-19)

Plan: `../KANBAN_BOARD_PLAN.md`, changed by the user's decisions: a project's board holds its own cards, **modules** (the project's work divided up), not tasks; columns are free stages (add, rename, describe, reorder, delete); item limits are soft (the count turns red); estimates are hours; tasks may be linked to a module; a customer's board shows the modules of all its projects.

- Delivery: `boards` (one per project, made with Backlog, Ready, In progress, In review, Done the first time it's opened), `board_columns`, `board_modules` (title, description, owner, `estimate_minutes`, `due_on`, priority, labels, `rank`), `board_module_tasks` (a task in one module at most; linking never changes it). Migration `b3d7f1a9e5c2`, `services/boards.py`, ranks in `services/ranks.py`.
- Endpoints: `GET /boards?work_unit_id=`, `GET|PATCH /boards/{id}`, `POST|PATCH|DELETE /boards/{id}/columns[/{col}]` (deleting moves its modules to the first column left), `PUT /boards/{id}/columns/order`, `POST /boards/{id}/modules`, `GET|PATCH|DELETE /boards/{id}/modules/{m}` (PATCH with `If-Match`), `PUT /boards/{id}/modules/{m}/position` (`{ column_id, after_module_id | before_module_id }`, neither = bottom), `PUT|DELETE /boards/{id}/modules/{m}/tasks/{task_id}`, `GET /customer-boards/{client_id}` (columns matched by name; each project with its columns and `can_edit`). Reading needs `delivery.work_unit.read`; changing anything needs `delivery.work_unit.write` or managing the project (`can_edit`). No new codes.
- Console: the project's **Board** tab (`BoardView`), `/customer-boards/:clientId` (`CustomerBoard`, linked from the customer page by route; a module moves only to a column of the same name on its own project's board). Shared pieces: `ModuleColumns` (columns, cards, drag with a drop line, "Move…" menu), `ModuleDialog` (the module's form and its linked tasks). Rules without React in `features/delivery/board.js`, tested in `tests/board.test.mjs`. The Tasks page's board (`TaskBoard`, `GET /tasks/board`) is unchanged.

## Team dashboard, person report and approvals (2026-12-07)

- `/team-dashboard` (`delivery/pages/TeamDashboard.jsx`, `ACCESS.teamDashboard`, sidebar Overview): a unit and every unit under it (`subtreeIds`), worked out in the browser from its open and finished tasks (`teamStats`; delivery's `/tasks/stats` takes one unit only). Cards, people and tasks open `TeamDrawer`.
- Person report (`delivery/components/PersonReport.jsx`): the default tab of `/users/:id`, and `/performance/me` / `/performance/:userId`. On-time %, duration and rework come from finished tasks (`personReport.js`), beside the team's figure; no ranking. Own report for everyone, others' with team dashboard access.
- `/approvals` (`features/approvals`): only what the person can decide (rules in `approvals.js`): tasks they review, quotations, leave, role changes whose active step is theirs, expenses. `useApprovals` feeds the menu badge, the home card and the page under the `['attention', orgId, …]` keys. The feature imports `delivery`, `sales`, `people` and `finance`; `app/` and `dashboard` import it.

## Project page (2026-12-07)

- A project's **Overview** is `features/project-home/ProjectHome.jsx`: milestones, tasks (its workstreams' too), the contract's invoices and payment terms, the customer's services, people and recent changes; each part only with its permission. Rules in `projectHome.js` (`tests/project_home.test.mjs`). The old overview is the **Details** tab; **Domain & services** reuses customers' `CustomerServices`.
- `project-home` is its own feature because it reads delivery, billing and customers; delivery's `ProjectDetail` imports it.

## Sidebar and project phases (2026-12-08)

- Names and order follow the Fillip enterprise PDF (this replaces the order under "One product, connected flows"). `SECTIONS` (`app/navigation.jsx`): Employee Self-Service, Governance & Strategy, Commercial & Revenue, Project & Delivery, Corporate Management, Technology & Assurance, Customer & Intelligence, Settings, Help; sub-headings are the PDF's module names (`app/settingsMenu.js`, `tests/settings_menu.test.mjs`). A page listed nowhere lands in Settings.
- Whoever may open `/ceo` starts with **CEO & Executive Control** (CEO Command Center, Dashboard, Team dashboard, Approval Dashboard) and has self-service folded near the end (`sectionsFor`); after signing in they land on `/ceo`. With more than 25 pages only the `startsOpen` sections begin open.
- A project's 13 tabs are grouped into Overview, Initiation, Planning, Execution, Monitoring (`delivery/projectTabs.js`, `tests/project_tabs.test.mjs`); `?tab=` addresses are unchanged. The PDF's Closure phase has no screen yet.
- `/people/approvals` is named **Role change approvers**.

## One flow of work (2026-12-07)

- `FLOWS` `work-to-done`: Checklist → Project template → Offering → Project → Tasks (also on the project's Plan tab).
- Saved checklists (`/playbooks`) are named **Tasks checklist** in the sidebar (2026-12-11). The project's "Services for this client" section (`ProjectServices`) was removed: a checklist is picked on New task ("Fill from a saved checklist", which wins over the one matched by kind of work) and repeats with "Make this task repeat". Rules made earlier stay under Tasks → Repeating. With "Make this task repeat" ticked, New task shows **the plan**: one row per preview date (made on, title, due, who does it, who checks it, steps), built by `repeatPlan` / `repeatPlanEnd` in `delivery/repeatRules.js` with delivery's title and due-date rules (`tests/repeat_plan.test.mjs`); `RepeatPicker`'s optional `onPreview` gives it the dates.
- An offering's `default_work_template_code` (set on create only; `PATCH /offerings` refuses it) is chosen on New project opened from its sale (`journey/useSaleTemplate`). A template task can bring in a saved service checklist.

- A running project's Overview and Plan show `ProjectReadiness` (rules in `delivery/readiness.js`, `tests/readiness.test.mjs`): template, set up, checklists, people. It replaced the Plan tab's general flow strip.

- Ready project template examples: `delivery/starterTemplates.js` (`tests/starter_templates.test.mjs`), offered on Project templates and on an empty plan; saved only when published.

- `FLOWS` `money-out`: Budget → Order → Expense → Salary.

## Approval Dashboard (2026-12-08)

- `/approvals` also takes reimbursement claims, purchase orders, stock transfers, repairs and disposals, calling the same API as each record's page; names follow the enterprise PDF (1.4). Inventory kinds follow `inventoryPageOn` and are empty for a company inventory doesn't serve.
- Not there yet, for want of a company-wide pending list: project change requests, bonuses, overtime, attendance corrections. Budgets, KPI targets and other Control requests are decided there too (`approvals/api.js`, proxy `/api/control` → `CONTROL_URL`, :8004; `control.approval.read`). Submitting needs an active Control approval policy, and there is no screen to create one (API only).

## Employee Self-Service (2026-12-08)

- `people/components/SelfService.jsx` (both home variants; check-in only on Attendance): Check-in / Check-out, **Apply for leave** (`/people/leaves?apply=1`), **Reimbursement claim** (`/people/payroll?claim=1`). All act on the signed-in person's record (`useMyWorker`, `GET /workers/me`); the home page imports it.
- Codes: `people.attendance.read` (check-in), `people.leave.apply` (not in the member preset: grant it per role), `people.compensation.read` (claim).
- People keeps times in UTC without a zone (`asUtc` in `people/selfService.js`, `tests/self_service.test.mjs`), files a check-in under the UTC date, and overwrites the time on a second check-in, so it is offered once.
- Team dashboard sits under Dashboard in the menu.

## Performance figures, proformas, list search, leads without an address (2026-12-08)

Frontend for growth-fbos PR #112 (deploy that first: Identity → Delivery → Revenue).

- **Performance:** `tasksApi.performance` (`/tasks/performance`), `teamAverage` (`/tasks/performance/team-average`), `activity` (`/tasks/activity`), `stats(..., { compare: true })`. Someone else's or a team's figures and feed need `delivery.performance.read` (`ACCESS.performance`, a sensitive read in no preset; access editor ability "See anyone's performance figures and activity"); a team's average is open to its members. The person report and the team dashboard (one team only: delivery's team scope doesn't include the teams under it) use delivery's figures when they may and fall back to working them out from tasks (`personReport.js`: `fromPerformance` / `fromMeasures`, `hoursText`, `activityText`). Averages under 3 people come back with `reason: 'too_few_people'` and are shown as "Not enough people to compare". The person report's Overdue card became Quality rating (overdue stays on Open tasks). The Tasks list has a due-date range (`due_from` / `due_to`); the task overview shows each count against 30 days ago and who is working on what.
- **Proformas:** `/invoices/new?proforma=1` (or the form's choice), numbered `PF-…` at once, owe nothing. On the invoice page: Mark as sent (no email), Convert to tax invoice (a draft tax invoice, opened next), Cancel, View PDF. `converted_to_id` / `converted_from_id` link the two. The invoices list filters by kind of document (`doc_type`).
- **Search:** `ListFilters`' `search` prop adds a box sent as `q` (opportunities also filter by expected close date).
- **Address later:** a lead may be qualified with no billing address (`CustomerFields addressOptional`, `billing_address: null`); quotations, invoices and proformas then answer `CLIENT_ADDRESS_REQUIRED` (or `PLACE_OF_SUPPLY_UNKNOWN`), and `customers/components/AddressNeeded` links to the customer to add it.

## Menu arrangement and document repository (2026-12-08)

- `/documents` (`documents/pages/DocumentLibrary.jsx`, `ACCESS.documents`): Central Document Repository over `GET /documents` without a subject (a client admin gets the company's, others their own uploads). Files are still added on their record; `documents/subjects.js` links each back (`tests/document_subjects.test.mjs`).
- Per the PDF: Org chart under Corporate Governance; Calendars and Leave Management under Attendance & Workforce; Models & vendors (`/inventory/catalog`) under Procurement; Client services under IT Infrastructure & DevOps; Roles under Security & Compliance; Task & Work Management under Project & Delivery.
- The first section listing a page takes it, so Tasks, My requests and Leave Management show in Employee Self-Service for most people and under their module for a company leader.
- `scripts/deploy_aapanel.sh` builds with `VITE_INVENTORY_PAGES=all` by default.

## Shifts, designations, payslips, exit assets (2026-12-08)

- `/people/shifts` (`ShiftManagement`, `manageAttendance`): create and list only. People applies the default shift to everyone and compares UTC times with its local ones, so late and overtime are wrong for IST (the page says so).
- `/people/designations` (`Designations`, `manageEmployees`): job profiles and pay bands, add and list only.
- Salary & Reimbursement shows pay runs and each run's **Payslips** only with `manageCompensation`: `people.compensation.read` is in the member preset, so the API gives every member every payslip (backend fix needed).
- Offboarding shows "Assets to return" (`people/components/ExitAssets.jsx`, `assets.asset.read`; imports `assets/api.js`).
- No overtime or regularisation screens: People has no endpoint that lists them.

## Strategic Initiatives and Roadmap (2026-12-08)

- `/initiatives` (`management/pages/Initiatives.jsx`: initiatives under a goal, with milestones and updates) and `/roadmap` (`Roadmap.jsx`), under Strategic Planning; `management.initiative.read` / `.manage`. Add and list only.
- Left out on purpose, backend incomplete: Control approval policies and delegations (a step's only approver is the requester, who may not approve, so **create no policy on live**), audit trail and SLA (nothing feeds them), report runs and audit exports (no worker), notification preferences (not read when sending), document share links (placeholder address), KPI results / corrective actions / scenarios / skills.

## Goal scope, webhook events, optional offering tax, client service margins (2026-12-09)

- Goals are set for the whole company or one org unit (`scope.unit_id`: a branch, department or team) and may sit under a parent goal (`parent_goal_id`); Planning filters the list with `GET /goals?unit_id=`.
- Webhooks: `WEBHOOK_EVENTS` (`features/communication/webhooksApi.js`) lists the exact event names the backend sends (subscriptions match exactly). Add a name there whenever a service starts raising a new notification event.
- Offerings: the tax category is an optional default (editable from the list). Quotation lines send their own `tax_category_code` (blank: offering default, else the company default from Billing settings); invoice lines already did. Proposals carry no tax.
- Client services have `price` (what the customer is charged, same currency as `cost`) and a computed `margin`; providers carry `usage` (customers, services, yearly cost and charge per currency). Renewal reminders are sent by revenue (`SERVICE_RENEWAL_REMINDER_DAYS`), not by the console.

## Personal tasks carry a team (2026-12-10)

- Delivery now files every task without a team under its assignee's home team, self-made tasks and logged calls included, so the Team column is filled. A personal task is told apart by the task's `personal` field, never by "no team": use `isPersonalTask` (`features/delivery/useTaskReviewers.js`), which falls back to "no team" only for a server without the field.

## Job descriptions (2026-12-11)

Frontend for `fbos_services` branch `feat/job-descriptions` (deploy that first: People migrations `h3b4c5d6e7f9` and `i4c5d6e7f8a1`, then restart Identity for the `people.job_description.write` / `.manage` codes, then the gateway).

- **Designations** (`/people/designations`, `ACCESS.designations`: job description writers and managers, and employee managers): a JD status and holder count per designation, filters, the company switch card (`job-description-settings`, manage only; off by default, and off means nothing reaches employees), **Import** (`JobDescriptionImportDialog`, one call `{ rows, apply }`, check first; not the `CsvImportWizard` flow) and **Link by title**.
- **Designation page** (`/people/designations/:id`, tabs `overview`, `description`, `versions`, `people` in `?tab=`): edit and retire the designation; the draft editor (`components/jobDescription/JobDescriptionEditor`: whole lists sent on save, rows checked by `draftProblems` first because People's errors name only the last part of a field); publish (manage); versions and compare; holders and acceptance (manage). Unsaved changes are guarded with `beforeunload` and `window.confirm` (the app uses `BrowserRouter`, so `useBlocker` is not available).
- Pure helpers in `features/people/jobDescriptions.js` (no imports, tested in `tests/job_descriptions.test.mjs`). Access rules: `readJobDescriptions`, `writeJobDescriptions`, `manageJobDescriptions`, `linkDesignations`, `designations`.
- **Employee page:** Posts has a Designation column and **Set designation** (`PUT /workers/{id}/posts/{post_ref}/job-profile`); a **job description** tab shows each live post's published JD.
- **My job** (`/people/my-job`, any signed-in employee): the employee's JD per post and "I have read and accept it". The accept task (`attributes.automatic_event === 'people.job_description.accept'`) opens My job: the gateway sets `record_link` to `/people/my-job`, `recordRouteFor` prefers it, and `TaskDetail` links there.
- **Change role:** a Designation select sends `new_job_profile_id`, fills access from the designation's `default_role_codes` while the roles are untouched, and shows old vs new duties. With job descriptions on, a linked post's title is locked (People refuses a typed title too). Openings fill their text from the seat's JD; interviews show the opening's requirements.
- Print: `PrintableJobDescription` + `@media print` in `features/people/jobDescriptions.css` (no server PDF).
- **Templates** (`/people/job-description-templates`, `ACCESS.writeJobDescriptions`; the Templates button on Designations, "Manage templates" in the picker): the company's own templates (`JobDescriptionTemplates`, editor `JobDescriptionTemplateEdit` at `/:id`, `/new` for a new one) above the 15 built-in starters, which are read-only and copied with "Copy and edit" (`from_code`). A published job description can be kept as one ("Save as template", `from_job_description_id`). The picker starts a draft with `templateId` (company) or `templateCode` (starter). Drafts get a copy, so changing or deleting a template changes no job description. Both editors share `JobDescriptionFields`; a template has no "Reports to". People migration `i4c5d6e7f8a1`.
- Not built: a "Remind" button for people who have not accepted (no endpoint), designation hover on the org chart (`/org-chart` has no designation ids), a Data import card, repeating duties becoming tasks (later, J-11).

## Reviews are tasks of the reviewer's (2026-12-11)

Frontend for `fbos_services` branch `feat/review-tasks` (deploy Delivery and the gateway first; no migration).

- When a task goes for review, Delivery gives its reviewer (or the person a workflow review stage names; none for a stage checked by a pool) a task "Review: <title>" with subject `delivery.task` = the task it checks and `attributes.automatic_event === 'delivery.task.review'` (`review_of`, `review_of_code`, `review_round`, `outcome`). One per round; it closes by itself when they pass it or send it back (`outcome` `passed` / `sent_back`, credited to whoever reviewed), and is cancelled when the task is cancelled or handed over. Handing it in by hand is refused (`REVIEW_TASK_CLOSES_ITSELF`). A company switches it off on the automatic tasks page.
- Rules in `features/delivery/reviewTasks.js` (pure, `tests/review_tasks.test.mjs`). On a review task's page `TaskActions` offers only "Open <code> to review" (plus assign / cancel for managers), and a note says it closes by itself; the checked task shows its rounds in `ReviewTasksPanel` (`GET /tasks?subject_type=delivery.task&subject_id=`).
- Being ordinary tasks of the reviewer, reviews show in their task lists, My work (the gateway links them to the checked task, "Task to review", and drops the duplicate decision row), the team dashboard and the person report, which adds a **Reviews Done** card (passed / sent back in the period).
- Past reviews: `python backfill_review_tasks.py` in Delivery (report only; `--apply` makes them as done review tasks dated when reviewed, with no due date). Run it on live only when asked.

## Secrets vault (2026-12-12)

Frontend for `fbos_services` branch `feat/secrets-vault` (deploy `09_assets` migration `1c49a176622d` and rebuild Identity first).

- **Routes & tabs:** `/vault` (`Vault.jsx`, `ACCESS.vault`, tabs **Company · Clients · Projects** in `?tab=` and drawer deep-links in `?secret=`). Also embedded as a `Credentials` tab on customer records (`CustomerDetail.jsx`, customer + customer's project credentials) and projects (`ProjectDetail.jsx`, Execution phase, `"Share with project team"` off by default).
- **Access & break-glass:** permission codes `assets.vault.read` (`ACCESS.vault`, in the member preset; visibility still filtered by grants), `assets.vault.write` (`ACCESS.vaultWrite`), and `assets.vault.manage` (`ACCESS.vaultManage`). A `client_admin` in their own organization gets `manage` level on every secret (plain `reveal` without a reason or notification). Non-admin `assets.vault.manage` holders see secret metadata and can manage sharing/history/access logs without a grant, cannot self-grant (`403 VAULT_SELF_GRANT`, sharing changes notify active user managers), and revealing an unshared secret is a `break_glass_reveal` requiring a 10–500 character reason and notifying active user managers.
- **Handling revealed values:** `vaultApi.reveal()` is called directly via `api.post` (never `useQuery`/storage/`console`), kept in component state only, auto-hidden after 30 s and on drawer close/secret switch, and clipboard copies schedule a 30 s conditional wipe (`features/vault/clipboard.js`) that survives closing the drawer.

## Meetings and minutes (2026-12)

Frontend for `fbos_services` branch `feat/meetings` (deploy `07_management` migration `d4f1b2c3e5a6` + `05_documents` changes and restart `01_identity` so `management.meeting.*` permission codes and `/internal/organizations` timezone are live).

- **Routes & navigation:** `/meetings` (`management/pages/Meetings.jsx`: tabs `upcoming`, `past`, `needs_approval`, `action_items` in `?tab=`, cursor `Pager`, `?new=1` quick-create trigger) and `/meetings/:id` (`management/pages/MeetingDetail.jsx`: tabs `agenda`, `attendance`, `proceedings`, `decisions`, `minutes`, `files` in `?tab=`). Added to Strategic Planning in `navigation.jsx` and `settingsMenu.js`.
- **Access & metadata:** `ACCESS.meetings` (`management.meeting.read` / `.manage`), `ACCESS.meetingsWrite` (`management.meeting.write` / `.manage`), `ACCESS.manageMeetings` (`management.meeting.manage`) in `features/auth/access.js`; entity label `meeting` in `features/access/permissions.js`; friendly error messages in `shared/api/errors.js`; document subject `management.meeting` in `features/documents/api.js` and `subjects.js`; webhook event constants (`management.meeting.*.v1`) in `features/communication/webhooksApi.js`.
- **Scheduling & minutes workflow:** `ScheduleMeetingDialog.jsx` schedules or edits meetings, sets internal attendees, external email guests, agenda items, optional linked records (`revenue.client`, `delivery.work_unit`, `management.goal`, `management.initiative`), and recurring series presets, using `GET /api/management/v1/meeting-people` (`useMeetingUsers.js` / `['meeting-people', orgId]`, active people ids and names only, no `identity.user.read` required). `MeetingMinutesTab.jsx` previews draft PDFs, submits minutes (blocking missing attendance and offering `allow_empty` confirmation when proceedings are blank), enforces chair-only `Approve` / `Send back` / `Reopen`, lists immutable approved versions (`Open PDF`, `Save PDF`, `Send by email`), surfaces retry banners for `pdf_stored === false` and Delivery `task_sync === 'failed'`, and renders `<RecordLink kind="task">` for synced Delivery tasks plus "Schedule next meeting" for recurring series.
- **Linked panels:** `<MeetingsPanel>` (`management/components/MeetingsPanel.jsx`) is mounted on `CustomerDetail.jsx` (`revenue.client`) and `ProjectHome.jsx` (`delivery.work_unit`), gated on `ACCESS.meetings` and prefilling linked record fields in `ScheduleMeetingDialog`. `MeetingsPanel` imports only `auth`, `organizations`, `shared/`, and `management`.

## Customer history (2026-12)

Frontend for `fbos_services` branch `feat/meetings` (deploy `02_revenue` migration `f2a3b4c5d6e7` and `07_management` migration `e5a6b7c8d9f0`).

- **Unified history endpoint & customer subject:** `activitiesApi.history(orgId, params)` calls `GET /api/revenue/v1/activities/history` (one of `client_id`, `lead_id`, `opportunity_id`, `contract_id`, newest first by `(occurred_at DESC, id DESC)`, cursor paged). `SUBJECTS.client = 'commercial.client'` and `TASK_SUBJECTS['commercial.client'] = 'revenue.client'` enable activity logging and delivery tasks on customers (`ActivityTimeline` trusts server ordering and drops browser sorting).
- **Sales pages & Customer History tab:** `LeadDetail.jsx`, `OpportunityDetail.jsx` (plus a **From lead …** header link when `lead_id` is set), and `ContractDetail.jsx` pass `historyOf` to `ActivityTimeline`, showing `"Show older"` cursor pagination and `"On <record>"` links (`historyOriginTag`) for items from sibling records while still logging new entries on the current record. `CustomerDetail.jsx` adds a **History** tab (`?tab=history`) gated on `ACCESS.activities` (`ACCESS.logActivities` to log).
- **Linking meetings & minutes sync:** `management/components/MeetingPicker.jsx` lists meetings linked to `revenue.lead` / `revenue.opportunity` / `revenue.contract` / `revenue.client` and offers **+ New meeting** via prefilled `ScheduleMeetingDialog` (`kind: 'client'`). Inside `ActivityTimeline`, choosing **Meeting** with `ACCESS.meetings` shows `MeetingPicker`, fills `occurred_at` / empty `summary`, and sends `meeting_id`; duplicate logging shows `MEETING_ALREADY_LOGGED` copy (`errors.js`). Timeline rows with `meeting_id` show **"Open meeting"** -> `/meetings/:id`. `relatedRecordPath` & `RELATED_TYPE_LABELS` cover `revenue.lead`, `revenue.opportunity`, and `revenue.contract` (`ScheduleMeetingDialog` offers those three only when prefilled). `MeetingMinutesTab.jsx` surfaces a retry banner when `meeting.history_sync === 'failed'` (`POST /meetings/{id}/history/sync`).
- **Import exceptions:** `customers` (`CustomerDetail.jsx`) may import `sales`' `ActivityTimeline` and `SUBJECTS` (verified cycle-free: `ActivityTimeline` imports only `auth`, `shared/`, `sales/`, and `management`'s `MeetingPicker`, never `customers`). Any feature may import `management`'s `MeetingsPanel` and `MeetingPicker`, which import only `auth`, `organizations`, `shared/`, and `management`.


## Subscription renewal tasks, rule source (2026-12-13)

- **Decided (retainer plan Q-R17):** repeating work is defined only in project templates, not on offerings. The offering "Recurring work" editor (S-5) was taken out before merge.
- Rules Delivery makes automatically carry `source` (`{ type, id, label }`). A rule from a project template's repeating task (`type: 'delivery.template_task'`) shows "From template: …" on the project's repeating-work list.
- Billing settings has "Renewal task for client subscriptions, days before (0 = off)" (`subscription_renewal_task_days`, 0–90, default 15). Tasks about a subscription are labelled "Client subscription" and have no page link. **Decided:** the subscription form does not show its renewal task (customers never imports delivery).
