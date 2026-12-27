# Build plan

## Goal of the first release

One complete, verified journey: sign in, enrol, take attendance, assess before and after, complete a follow-up, approve a report, share it with a funder.

## Decisions

| Topic | Decision | Reason |
| --- | --- | --- |
| Framework | Next.js App Router, TypeScript strict, Tailwind CSS, Recharts | Requested stack |
| Database and sign-in | Local Supabase: PostgreSQL 17, Auth, row-level security | Runs on one computer with Docker, no cloud account |
| Where data is read | On the server only, with the signed-in person's own token | The browser never receives a database key, and database policies apply to every query |
| Calculations | One pure TypeScript module in `src/domain/metrics` | Dashboard, report and export call the same code, so they cannot disagree |
| Approved reports | Two stored copies: internal and external | A funder can read only the external copy, which already has small groups removed |
| Languages | Typed English and Bahasa Melayu dictionaries | A missing translation fails the type check |
| Page caching | Off | Every screen is private and must show the latest record |

## Order of work

1. Database: tables, constraints between organisations, access policies, audit, workflow functions.
2. Calculations with unit tests, checked against the 20 required pre and post pairs.
3. Demo data that can be loaded and reloaded on request.
4. Screens in the order a programme runs: programme, enrolment, sessions, assessment, follow-up, report.
5. Access tests, browser journeys, print and export checks.
6. Documentation and an honest status list.
