# Documentation analysis

Source documents (workspace `../docs/`, unchanged):

| File                                                                                                                 | Used for                                                                                     |
| -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `Admin_Design.pdf` (25 pages)                                                                                        | UI/UX source of truth for the web workbench: layout, components, colours, typography, states |
| `Backlogs.xlsx` (sheet `Sheet1`, 64 work items; the other names in the workbook are Excel defined names, not sheets) | Functional requirements, modules, acceptance criteria, business rules                        |

## 1. Design reference — page map (Admin_Design.pdf, 25 pages, updated 2026-11-25)

| PDF page | Screen                                                                                        | Route                                                                           |
| -------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1        | Today (greeting, Needs your review, KPIs, Unwell animals)                                     | `/operations`                                                                   |
| 2        | Animals list                                                                                  | `/animals`                                                                      |
| 3        | New arrival · step 1 of 3 (Animal → Kennel → Confirm), then arrival exam                      | `/animals/new`, `/animals/new?animal=…`                                         |
| 4        | Animal detail (tiles, health record, AI summary, stay)                                        | `/animals/[id]`                                                                 |
| 5        | Release animal (before-release checks, release details)                                       | `/animals/[id]/release`                                                         |
| 6        | Cases (card grid)                                                                             | `/cases`                                                                        |
| 7        | Case detail (AI summary, follow-ups, linked observations, assignee, evidence, notes)          | `/cases/[id]` (`/cases?id=` redirects)                                          |
| 8        | Review · "1 of 3"                                                                             | `/review`                                                                       |
| 9        | Inspections (AM/PM, block cards)                                                              | `/inspections`                                                                  |
| 10       | Medication (Today / Schedules / Log)                                                          | `/medication`                                                                   |
| 11       | Audit log                                                                                     | `/audit`                                                                        |
| 12       | Users & roles                                                                                 | `/users`                                                                        |
| 13       | Settings hub                                                                                  | `/settings`                                                                     |
| 14–19    | Kennels & rooms, Species, Checklist templates, Symptom taxonomy, Glossary, Notification rules | `/settings/kennels` … `/settings/notifications` (`/master-data?tab=` redirects) |
| 20       | Modals/drawers: Add observation, Add follow-up, Add user, Edit details                        | shared dialogs                                                                  |
| 21       | Settings create modal / edit drawer / row-menu confirm for each type                          | `src/features/settings/*`                                                       |
| 22       | Page, record and row "⋯" menus + menu rules                                                   | all "⋯" menus                                                                   |
| 23       | Assign follow-up, Add schedule (with error), Close case confirm, toasts, empty state          | shared dialogs, `sonner` toaster, `EmptyState`                                  |
| 24       | Colour, type, components, rules                                                               | `src/app/globals.css`, `src/components/**`                                      |
| 25       | Sidebar                                                                                       | `src/components/layout/sidebar.tsx`                                             |

## 2. Design system (page 24)

- **Typeface**: Plus Jakarta Sans (`next/font`), IBM Plex Mono for microchips only. Scale: metric 40/700 (`.text-metric`), page title 32/700 (`.text-page-title`), section 18/700 (`.text-section`), body 14 (400/600), captions 12/600.
- **Colour**: ink `#0F1115` (primary buttons, active nav, selected pills), one accent `#2F6BFF` (links, AI, info), surface `#FFFFFF`, canvas `#F3F4F6`; feedback success / warning / error / info + neutral. Status = dot + word (`StatusDot`); tinted tag pills (`StatusChip`).
- **Shape**: radius 20 cards with a soft shadow and no border, pill buttons/inputs/tabs, no nested cards. Floating white sidebar card (300 px ≥ 1280 px, icon rail on tablets, drawer on phones); no top bar.
- **Rules applied**: one ink button per page (other actions in "⋯"); one filter row = pill tabs + pill search; forms open as modal or drawer; no spec text or requirement IDs in the UI; destructive menu items last, red, after a divider, "…" when a confirm follows.

## 3. Modules (from the backlog)

| Module                            | Web scope implemented                                                                        |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| M1 Arrival & Onboarding           | New arrival (2 steps: details + arrival exam), edit profile, release                         |
| M2 Animal Profile & Health Record | Animal list, profile, timeline, AI summary with citations, PDF export (print)                |
| M3 Daily Health Inspection        | Session board, record and edit inspection (template driven), reminders                       |
| M4 Ad-hoc Health Observation      | New observation with media references, evidence viewer                                       |
| M5 Medication Administration      | Due list, record dose (double-recording blocked), schedules, administration log              |
| M6 AI Routing & Extraction        | Mock AI worker (matching, sign extraction, routing), AI confirmation, review queue           |
| M7 AI Clinical Summary            | 30-day animal summary and case summary, each statement citing record IDs                     |
| M8 Health Case Management         | Case list and detail, assign, follow-ups, notes, evidence, close with reason, reopen         |
| M9 Operations Dashboard           | KPIs, unwell animals, filters, quick assign, web shell                                       |
| M10 Audit & Traceability          | Append-only hash-chained audit, query, detail, CSV export (itself audited)                   |
| M11 Administration                | Users and roles, kennel scopes, all master data tabs                                         |
| M12 Notifications                 | Notification rules, in-app notifications (push/email mirror), reminders, escalation settings |

Mobile-only items (biometric unlock, SecureStore, SQLite offline capture, certificate pinning, device push registration: FE-003 mobile parts, FE-018, FE-019, FE-026) and pure backend or infrastructure items (NestJS, Prisma, Service Bus, Azure OpenAI, Key Vault) are out of scope for this web app. They are represented by the mock service layer (`src/services`) so the real API can replace it later.

## 4. Conflicts found and decisions taken

| #   | Conflict                                                                                                                                                          | Decision                                                                                                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | FE-001 specifies **Expo + React Native Web**; the request specifies **Next.js**                                                                                   | Next.js (App Router) as requested. The component and token structure follows FE-002, so it could be ported.                                                                                                                                                        |
| 2   | Sidebar footer says admin items are visible to **supervisors**, auditors and admins, but the role matrix (p.9, BE-005) gives supervisors **no** admin permissions | The Admin section is shown to every role, as in the p.1 design where officer J. Tan sees it. Items the role can't open carry a lock icon. Each page is gated by the matrix; opening a locked page shows the p.17 access-denied screen, and the attempt is audited. |
| 3   | BE-017 "Only officers can close" vs matrix "Assign & close cases: Officer, Vet, Supervisor"                                                                       | The matrix is applied, with "officers" read as officer-IdP clinical roles.                                                                                                                                                                                         |
| 4   | Design shows **42** active animals, but the board has only 18 kennels (KC1–KC3) and BE-003 asks for **20** demo animals                                           | Seeded 17 active animals (one per occupied kennel) plus 6 released. Every count is computed from the data, never hard-coded.                                                                                                                                       |
| 5   | Microchips are shown with 14 digits (`900 1234 5678 911`); ISO 11784 chips have **15**                                                                            | 15 digits are stored and validated, displayed as `900 1234 5678 0911`.                                                                                                                                                                                             |
| 6   | Design screens are fixed on **Wed 21 Oct 2026, AM session**                                                                                                       | A configurable demo clock (`NEXT_PUBLIC_DEMO_NOW`) anchors the seed data. Set it to `real` to use today.                                                                                                                                                           |
| 7   | Inspection board shows Max "Due" while Lucky/Bella are "Overdue" with the same 08:00 due time                                                                     | One rule is applied: a session check is overdue once its due time (AM 08:00 / PM 16:00) has passed. Animals awaiting their arrival exam are excluded from daily checks.                                                                                            |
| 8   | Dashboard "Assign" is shown for a monitored animal with **no open case** (Bella)                                                                                  | Assigning sets a monitoring follow-up on the animal; for animals with an active case it adds a follow-up to that case.                                                                                                                                             |
| 9   | AI confirmation (FE-012) is a mobile screen; the web needs a home for unconfirmed AI results                                                                      | The web "New observation" dialog shows the confirmation step. Unconfirmed results, and those created from inspections or exams, wait in the Review queue as "Awaiting confirmation".                                                                               |
| 10  | FE-008 lists the arrival exam rows with "respiratory"; BE-011 daily rows use "cardiorespiratory"                                                                  | Arrival exam uses Respiratory and the daily checklist uses Cardiorespiratory, as each item states.                                                                                                                                                                 |

## 5. Business rules implemented (traceability)

- Microchip unique across active stays; released animals drop out of monitoring and AI matching (BE-009, AI-002).
- Completing the arrival exam starts active monitoring; abnormal exam rows require a note and create observations for AI routing (BE-010, FE-008).
- One AM and one PM inspection per animal per day; edits are audited; any abnormal item or free text publishes an observation for AI routing (BE-011).
- Observations are saved even if AI is unavailable; AI results below the confidence threshold (80%) or without a match go to the review queue (BE-012, BE-019, DES-007).
- Case rules engine: timeline only, update open case, new case, reopen closed case within the related-sign window, with earlier data kept (BE-018).
- Case transitions: invalid transitions return 409; close requires a reason and note (BE-017, FE-016).
- Medication: time and officer captured automatically; double-recording the same dose is blocked; due list shows missed doses (BE-015, FE-013).
- RBAC and kennel scoping are enforced in the service layer. Out-of-scope access returns 403 and is audited (BE-005).
- The audit log is append-only and hash-chained, with verification. Only auditors and admins can query it, and exports are audited (BE-006, BE-023).
- Disabling a user blocks sign-in and API access immediately; all user changes are audited (BE-007).
- Checklist template changes apply to new inspections only, and recorded inspections keep their version (BE-008).
