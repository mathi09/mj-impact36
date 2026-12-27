# Who may do what

A person can belong to several organisations with a different role in each. The active organisation is always shown at the top of the page, and every query and export uses that one only.

## The five roles

| Role | In one sentence |
| --- | --- |
| Platform administrator | Creates and archives organisations and appoints their administrators. Sees no participants. |
| Organisation administrator | Runs one organisation: members, programmes, permission notices, approval and sharing of reports, retention review. |
| Programme manager | Runs the programmes assigned by the administrator: cohorts, enrolment, import, assessments, report drafts, exports. |
| Coach | Works with the assigned cohorts: attendance, coaching, assessments, outcomes and own follow-ups. |
| Funder | Reads the approved reports that were shared with that person. Nothing else. |

## How a request is checked

1. **The page and the action.** Every page and every form action checks the session and the role on the server. The wrong role gets 403. The right role with an ID from another organisation gets 404. A visitor is sent to sign-in.
2. **The database.** All reading and writing happens with the signed-in person's own token, so the row-level policies of PostgreSQL apply again. Most changes go through database functions that check role, assignment and the state of the record. A direct request to the database address meets the same rules.
3. **Foreign keys.** Records that belong together carry the organisation ID in the key. A reference across two organisations is refused even if a check above it were wrong.

4. **The second step.** Where two-step sign-in is switched on or asked for, the database gives nothing to a session that has only the password. Someone who stole the password can read the person's own name and language and nothing else.

The secret key is used on the server for six things only: accepting an invitation, storing an approved report, counting sign-in attempts, replacing a forgotten password, checking whether everything works, and the commands of the person who runs the installation.

## Matrix

Yes means within the person's own organisation. "Assigned" means only the assigned programmes or cohorts.

| | Platform administrator | Organisation administrator | Programme manager | Coach | Funder |
| --- | --- | --- | --- | --- | --- |
| **Organisations and members** | | | | | |
| Create, archive and restore an organisation | Yes | No | No | No | No |
| Appoint organisation administrators | Yes | Yes | No | No | No |
| Invite, suspend and change other members | No | Yes | No | No | No |
| Change settings, notices and measures | No | Yes | Read notices and measures | No | No |
| Decide who must use two-step sign-in, see who has it | For platform administrators | Yes | No | No | No |
| Read the change history and who opened a participant | No | Yes | No | No | No |
| Review retention, keep personal details longer, remove them | No | Yes | No | No | No |
| **Programmes** | | | | | |
| Create a programme, assign its managers | No | Yes | No | No | No |
| Edit, archive, add cohorts, coaches, targets and measurement points | No | Yes | Assigned | No | No |
| **Participants** | | | | | |
| See people and their timeline | No | Yes | Assigned | Assigned | No |
| Enrol, import, edit, transfer, end an enrolment | No | Yes | Assigned | No | No |
| See the phone number | No | Yes | Assigned | Assigned, with permission for contact | No |
| Record that someone gave permission | No | Yes | Assigned | No | No |
| Record that someone withdrew permission | No | Yes | Assigned | Assigned | No |
| **Delivery** | | | | | |
| Create and edit training sessions | No | Yes | Assigned | No | No |
| Create and edit coaching sessions | No | Yes | Assigned | Assigned | No |
| Mark and correct attendance | No | Yes | Assigned | Assigned | No |
| Read a private coaching note | No | Own notes | Assigned | Own notes | No |
| Create a follow-up action | No | Yes | Assigned | Assigned | No |
| Update a follow-up action | No | Yes | Assigned | Own actions | No |
| Hand an action to someone else | No | Yes | Assigned | No | No |
| **Measurement** | | | | | |
| Record and correct assessments and outcomes | No | Yes | Assigned | Assigned | No |
| Import scores and business values from a file | No | Yes | Assigned | No | No |
| Create and publish assessment templates | No | Yes | Yes | No | No |
| See the Overview, compare programmes and years | No | Yes | Assigned | No | No |
| Export pseudonymised data | No | Yes | Assigned | No | No |
| **Reports** | | | | | |
| Draft, submit, start a new version | No | Yes | Assigned | No | No |
| Return, approve, share, stop sharing, withdraw, clear a review | No | Yes | No | No | No |
| Read an approved report that was shared | No | Yes | Assigned | No | Only the shared funder copy |

## Pages

| Pages | Who can open them |
| --- | --- |
| `/more`, `/account`, `/two-step` | Everyone signed in |
| `/sign-in/code` | Someone who entered the password and still has to enter the code |
| `/sign-in`, `/forgot` | Everybody. `/forgot` works only where email is set up and gives the same answer for every address. |
| `/invite/[token]`, `/reset/[token]` | Whoever has the link. An invitation works once and for seven days, a link for a new password once and for one hour. |
| `/api/health` | Everybody. It says only whether the application works. |
| `/platform` | Platform administrator |
| `/overview`, `/programmes`, `/programmes/compare`, `/programmes/[id]`, `/programmes/[id]/edit`, `/participants/new`, `/participants/import`, `/participants/import/[id]`, `/participants/import/template`, `/participants/[id]/edit`, `/assessments/import`, `/assessments/import/template`, `/assessments/templates`, `/assessments/templates/[id]`, `/outcomes/export`, `/reports`, `/reports/new`, `/reports/[id]`, `/reports/[id]/edit`, `/settings`, `/settings/notices`, `/settings/measures`, `/settings/exports` | Organisation administrator, programme manager |
| `/programmes/new`, `/settings/organisation`, `/settings/members`, `/settings/measures/new`, `/settings/audit`, `/settings/audit/reading`, `/settings/retention` | Organisation administrator |
| `/today`, `/record`, `/participants`, `/participants/[id]`, `/sessions` and its pages, `/coaching`, `/follow-ups/new`, `/follow-ups/[id]`, `/assessments`, `/assessments/record`, `/assessments/[id]`, `/outcomes`, `/outcomes/record` | Organisation administrator, programme manager, coach |
| `/shared-reports`, `/shared-reports/[id]` | Funder |

## Rules that may surprise you

**Two assignments decide what staff see.** A programme manager sees a programme after an administrator adds them to it. The programme owner is added automatically if that person is a programme manager. A coach sees a cohort after a manager assigns them to it, and loses it as soon as the assignment ends.

**Permission dates.** An older answer never replaces a newer one. The permission form refuses a date before the latest answer. Enrolment and import keep the newer answer without asking and never undo a withdrawal made on the same day.

**People without monitoring permission** can still join training, and staff can still record their results. The form says that these results are left out of the analysis.

**Finding an existing person.** While enrolling, a manager sees possible matches from the whole organisation, so the same person is not entered twice. A record outside the manager's own programmes can be used only when the phone number or the registration reference proves the match. A matching name alone never joins two records.

**Follow-ups.** An action can only be given to someone who can open that participant. If a coach has lost access, the next action planned on completion goes to the person who recorded it. A note or an action can refer only to a session the participant was part of.

**Private notes** are readable by the author and by the programme managers assigned to that programme. An organisation administrator cannot read notes written by others, and notes never appear in a report or an export.

**Attendance lists.** People enrolled on or before the day of a group session are on its list. Later joiners appear on coming sessions only. A transfer keeps the attendance already taken and moves only what is still to come.

**Archived programmes and cohorts** are read only for participant records. Reports and exports still work. Recording a withdrawal and removing personal details stay possible.

**Approval by the author.** Unless you change it, the person who submitted a report can also approve it, because a small organisation may have one administrator. The page points it out. Settings, Organisation has the rule "A second person approves each report". With it, the database refuses the approval by the person who submitted, and the page says so. The system also warns, but does not stop, when another approved report covers almost the same people.

**Who opened a participant.** Settings, Organisation can switch on a record of who opened the pages of a participant: the record itself, its form, a follow-up action, an assessment and the forms for scores and business values. It holds one line for each person and day, for twelve months, and only administrators can read it. If the line cannot be written, the page does not open. Lists, sessions, reports and data files are not part of it: the history of data files shows those who made a file. The record starts on the day it is switched on. Tell your staff before you switch it on.

**Funder view.** A funder sees "Approved on" with a date and no staff name. Withdrawing a report, stopping the sharing, suspending the member or a participant's withdrawal of monitoring permission closes the report at once.

**The last administrator** of an organisation cannot be suspended or given another role.

**Two-step sign-in** belongs to a person, not to an organisation. Everyone can switch it on under My account. An organisation can ask for it: then it stays closed to those who have not set it up, while their other organisations stay open. Whoever sets the rule must use two-step sign-in already. An administrator cannot switch it off for somebody else, because a stolen administrator account could then open the others.

## What the database accepts without a function

Signed-in people can write these fields directly, still limited by the policies above. Everything else is refused with the database error 42501.

| Table | Allowed |
| --- | --- |
| `profiles` | Own name and language |
| `organisations` | Settings, by the administrator |
| `programmes`, `cohorts`, `programme_waves`, `programme_targets` | Set up by managers |
| `programme_managers`, `cohort_coaches` | Add and remove |
| `participants`, `participant_identities`, `participant_contacts` | Correct details, by managers |
| `sessions` | Edit and cancel |
| `coaching_notes` | Own notes |
| `outcome_indicators` | Name, order, on or off |
| `reports` | Create and edit while a draft |

## What proves it

| Claim | Test |
| --- | --- |
| Every page, every role, wrong organisation, visitor | `tests/e2e/access.spec.ts` |
| Every table and function with another organisation's ID, direct writes, cross-organisation references | `tests/integration/access.test.ts` |
| Coach and funder limits, private notes, handover | `tests/integration/delivery.test.ts`, `tests/integration/reports.test.ts` |
| Invitations, last administrator, suspension | `tests/integration/administration.test.ts` |
| Changed form fields, cookies, headers and sign-in limits | `tests/e2e/security.spec.ts` |
| Half a sign-in opens nothing, rules for each role, limits on guessing, a lost phone | `tests/integration/two-step.test.ts`, `tests/e2e/two-step.spec.ts` |
| Links for a new password: once, for one hour, same answer for every address | `tests/integration/password-links.test.ts`, `tests/e2e/mail.spec.ts` |
| Answers from a file: only assigned programmes, only with permission, nothing replaced without a reason | `tests/integration/answer-import.test.ts`, `tests/e2e/answer-import.spec.ts` |

## Limits

- The change history holds edits, permissions, approvals, sharing, access changes and exports. Reading is recorded only if the organisation switches it on, and only for the pages of one participant. Lists that show names are not covered.
- An organisation administrator cannot reset a password. With email, people ask for a link themselves. Without it, the person who runs the installation does it with `npm run user:password`, or on a server with `./impact360.sh password`. A new password signs out the other devices and is written to the change history.
- After eight wrong passwords for one address within five minutes, or five wrong codes within fifteen minutes, nobody can sign in with that address for a while. The count is shared by all servers.
- An administrator cannot switch off two-step sign-in for a lost phone. The person who runs the installation does it with `npm run user:two-step`, or on a server with `./impact360.sh two-step-off`.
