# Implementation status

Version 0.2.0, 28 December 2026.

The complete workflow works from sign-in to a report shared with a funder: enrol, take attendance, assess before and after, follow up, review, approve, share. It runs on one computer for trying it out, or on a server for use on phones. It was tested with fictional data and is not in use anywhere. What real participants need first is listed in [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md).

"Works" in this document means that an automated test covers it and passed. Section 2 names the test for each requirement of the specification.

New since version 0.1.0: two-step sign-in, optional email, import of scores and business values, comparison of programmes, approval by a second person, a record of who opened a participant, encrypted backups every night, and the installation on a server.

## 1. Checks that were run

On Linux with Node.js 22, Docker 29 and Chromium, on the version described here:

| Command | Result |
| --- | --- |
| `npm run lint` | Passed, no warnings |
| `npm run typecheck` | Passed |
| `npm test` | 306 of 306 passed |
| `npm run test:integration` | 133 of 133 passed |
| `npm run build` | Passed |
| `npm run test:e2e` | 120 of 120 passed, against the production build |
| `npm run test:server` | The same 133 and 114 of 114, against the server installation over HTTPS. The five email tests need settings of their own and were run there separately. The test that interrupts the sign-in service runs on the local copy only; on the server this was done by hand. |
| `npm audit` | 0 known vulnerabilities on that day |

**Results**, checked in a second way:

- The results of the demonstration were worked out again from the exported data file with a separate Python program. Matched people, means, gain and the number above 50% were the same.
- One user opened a programme with 2,010 invented people, 1,990 of them with scores before and after. The dashboard, a report, the data file and a separate calculation in the database gave the same results.

**Other browsers.** The same browser tests ran in two more engines, both on Linux: WebKitGTK 2.52.6, which shares its engine with Safari, and Firefox 153. In each of them 115 of 115 passed. A small program outside this repository drives them. The other five tests need more control over a browser than that program has, so they ran in Chromium only: keeping the application on a home screen, a form sent from another website, keys and searched names in the traffic, and a form that changes while its answer is on the way. What these runs led to:

- Reports printed from Safari's engine used a third of the page. Now they use the whole page, and no heading is left alone at its end.
- In a PDF saved from Safari's engine or Firefox, digits in tables could be seen but not searched or copied. In Firefox this was also true of bold text.
- Empty boxes for a date or time looked filled in, because Safari's engine shows today's date there in grey. The page now says that nothing is chosen.
- When an import file was changed or deleted after it had been chosen, Firefox waited for ever or spoke of a lost connection, and Safari's engine of the wrong kind of file. The page now looks at the file before it sends anything and asks for it again.

**Setting up:** the README was followed from an empty folder: install, start, add the demonstration, sign in with every account. Then a first organisation was set up from an empty database, up to the first enrolled person.

**Updating:** version 0.1.0 was installed as it was delivered, with its demonstration and one changed name. Then the steps of the README brought it to this version. Every record was still there, and all 133 database tests passed on the updated copy.

**Server installation**, on the same machine:

- With a certificate for trials, a certificate from files, and nginx in front. Also as an ordinary user with strict file permissions.
- An update while somebody was working: visitors saw a notice for about two seconds, and nothing was lost. An update that failed on purpose was undone, and the earlier version ran again.
- The server was deleted and set up again with new secrets, and the backup was restored. Participants, accounts and devices for two-step sign-in were the same as before.
- Each program was killed while running. It started again by itself.
- After all tests, the logs of all programs held no email address, name, secret link or session.
- Somebody who presses Save while the server restarts gets a message, keeps the entries and can save again.
- The sign-in service was stopped while somebody was working. The page said that it could not be loaded, and afterwards the person went on without signing in again.

**Backups** were restored after the data had been changed on purpose, into an empty database, and from an older version. A damaged file, a wrong passphrase and a file from a newer version changed nothing.

**Speed**, on a computer with 4 processor cores that also ran the program that made the visits:

| People at the same time | Pages opened | 95 of 100 pages were there within |
| --- | --- | --- |
| 60, one page about every 3 seconds | Lists, dashboard, participants, reports | 0.6 seconds |
| The same, while complete journeys were being saved | The same | 0.9 seconds |
| 120 | The same | 3.2 seconds |
| 10 managers, each with 2,000 participants | The same | 0.5 seconds |

After several runs, the slowest one is given. Other organisations with more than 4,000 people were on the server at the same time.

**Security scan** with OWASP ZAP, an open-source program that attacks a website on purpose. It ran on this computer against the server installation, with about 106,000 requests from signed-in accounts of every role:

- The addresses of all pages, and all 84 forms that have fields. No attack got through.
- Scripts placed in addresses and text boxes, on nine pages opened in a real browser. None ran.
- Hidden files, lists of folders and known faults of older servers. Nothing was found.
- It led to six corrections. Three kinds of odd addresses and invisible characters in a text ended in an error page. The HTTPS header was missing on scripts and pictures. A busy sign-in service made people look signed out. All of them now have a test.

A scan finds typical mistakes. It is no proof that the application is secure.

## 2. Acceptance tests of the specification

| Requirement | Test |
| --- | --- |
| Dashboard and report show 24 enrolled, 20 matched, 83.33%, 4.65, 9.20, 4.55, 20 improved, 18 above 50%, 20 at 50% or more | `tests/e2e/demo.spec.ts`, `tests/integration/demo.test.ts`, `tests/unit/comparison.test.ts` |
| The same figures worked out by the database alone | `tests/integration/demo.test.ts` |
| 0 to 4, 4 to 4, 8 to 6, target out of reach because of the scale | `tests/unit/comparison.test.ts` |
| Negative profit at the start, missing values | `tests/unit/outcomes.test.ts`, `tests/integration/measurement.test.ts` |
| Different assessment versions, no matches | `tests/unit/comparison.test.ts`, `tests/unit/report.test.ts`, `tests/integration/measurement.test.ts` |
| Importing twice adds nobody | `tests/integration/participants.test.ts`, `tests/e2e/import.spec.ts` |
| Browser journey from sign-in to approval, still there after a reload | `tests/e2e/journey.spec.ts` |
| Both languages, phone and desktop, no sideways scrolling at 360 px | `tests/e2e/screens.spec.ts` |
| Print layout and content of the data file | `tests/e2e/demo.spec.ts`, `tests/e2e/journey.spec.ts` |
| Coach and unassigned cohort | `tests/integration/access.test.ts`, `tests/e2e/access.spec.ts` |
| Another organisation, with known IDs | `tests/integration/access.test.ts`, `tests/e2e/access.spec.ts` |
| Funder sees no draft, small group, participant or data file | `tests/integration/access.test.ts`, `tests/integration/reports.test.ts`, `tests/e2e/journey.spec.ts` |
| Withdrawn research permission leaves the person out of a new research file | `tests/integration/reports.test.ts`, `tests/unit/export.test.ts` |
| An approved report does not change after a correction | `tests/integration/reports.test.ts`, `tests/e2e/journey.spec.ts` |
| Dashboard, report and data file agree, and differences are explained | `tests/integration/demo.test.ts`, `tests/unit/export.test.ts` |

## 3. What works

| Area | Included |
| --- | --- |
| Server | Installation with one command, HTTPS, backups every night, updates that are undone when they fail, new keys, address for monitoring. The demonstration can be added, but only after its owner allows it in the settings. |
| Phones | Screens for a width of 360 px and up, an icon on the home screen |
| Access | Sign-in by invitation, five roles, several organisations for one person, language choice, new password, suspension that works at once |
| Two-step sign-in | A code from an authenticator app after the password, up to five devices. An organisation can ask it of administrators, of staff or of everyone, and the database refuses whoever has not set it up. |
| Email (optional, off as delivered) | Invitations, a link for a forgotten password, and notices about changes to an account. Nothing goes to participants. |
| Programmes | Programme, cohorts, coaches, follow-up schedule, targets, archive and restore |
| Participants | One record for each person, stable code, transfer with history, timeline, five permissions with history, removal of personal details |
| Import of participants | Template, column matching, errors by row, duplicates, confirmation, second check at confirmation |
| Import of scores and business values | By participant code for one measurement point. Errors by row, the same file twice adds nothing, answers on record are replaced only with a reason and stay in the history. |
| Delivery | Training and coaching sessions, attendance for a whole cohort, corrections with a reason, private notes, coaching report for each session, list of outstanding reports, "My follow-ups" |
| Measurement | Versioned questionnaires in two languages, direct scores or totals of questions, five business measures, corrections that keep the earlier answer |
| Results | Dashboard, lists behind every count, targets, breakdowns, coverage at each point, fixed group over time, programmes or years side by side |
| Reports | Draft, review, approval, sharing, withdrawal, internal and funder copy, A4 print, small groups left out. An organisation can require a second person for the approval. |
| Data files | For monitoring or research, two layouts, data dictionary, export history |
| Settings | Organisation, members, notices, measures, change history, retention review with decisions to keep somebody's details longer |
| Record of readers (off unless an organisation asks for it) | Who opened the pages of a participant and on which day, for twelve months |
| Platform | Organisations and their administrators, without access to participants |

## 4. Not built

- Upload of evidence files. A text reference can be entered.
- A message to somebody when the server stops. The address `/api/health` can be watched by another program.
- Copies of the backups in another place. The server makes them on its own disk, and [docs/SERVER.md](docs/SERVER.md) shows how to fetch them.
- Consent by a parent or guardian. Age bands start at 18.
- Everything in [docs/ROADMAP.md](docs/ROADMAP.md).

## 5. Known limits

- **Internet connection.** Every entry needs one. If the connection fails while saving, the entries stay on the screen and can be saved again. Nothing is stored on the phone.
- **One server.** No second server takes over when it fails. After a loss, the backup of the night before is restored on another one.
- **IPv4 only.** The server answers visitors with IPv6 addresses only through a web server in front of it.
- **Small groups.** The protection covers each table and pairs of reports. It does not cover every combination of district, age and sector, or knowledge from outside. Totals such as "18 of 20" stay visible, as the specification asks. See [docs/FORMULAS.md](docs/FORMULAS.md), section 9.
- **Approval.** Unless the organisation asks for a second person, one person can submit and approve the same report. The screen warns but does not stop it.
- **Record of readers.** It covers the pages of one participant. It does not cover lists that show names, session pages or somebody with the database password.
- **Free text.** Names written into a group summary, a reason or a report are not found or removed automatically.
- **Wrong passwords and codes.** Eight wrong passwords for one email address within five minutes, or five wrong codes within fifteen minutes, close the sign-in for a while. Somebody who knows an address can use this to keep its owner out for some minutes.
- **Two-step sign-in** has no recovery codes to print. Someone who loses the phone uses a second device or asks the person who runs the installation.
- **Business values** hold the day they were asked. Values saved with version 0.1.0 do not have it, and the application leaves it empty instead of guessing.
- **Boxes for dates and times** use the format of the browser. What was chosen is also written out in words, such as 27 December 2026 or 9.00 am.
- **Results are descriptive.** There are no significance tests or confidence intervals, and no statement about causes.
- **A report has one language.** Sentences that a manager writes are not translated.
- **Secret key.** After it is replaced, old links to a search result open the full list.

## 6. Not verified

- A server on the internet, a real domain, a certificate that is made automatically, and processors other than x86-64
- A Supabase project in the cloud
- Real phones, Safari itself, Edge, Windows and macOS. Only the engine of Safari and Firefox were tried, both on Linux.
- The Malay wording, by a native speaker. The [README](README.md) explains how somebody can correct it in a spreadsheet.
- Use with a screen reader by a person. Only automatic accessibility checks were done, on every page.
- Email through a real mail server. It was tested with a mail catcher on the same computer, also over an encrypted connection.
- Security, by somebody who did not build the application
- Compliance with any law or research ethics rule. Software cannot show that.

## 7. Choices the specification left open

- A participant's code in data files is random and differs for each programme. It is not the code that staff see.
- The smallest group for funders can be set from 3 to 50. The default is 5.
- A person who left the programme stays in the enrolment total. An enrolment entered by mistake does not count.
- A coach can record that a permission was withdrawn, but not that it was given.
- A searched name is encrypted in the page address, so that it does not appear in server logs or on a shared phone.
- Each approved report is stored twice, as an internal and a funder copy, with a checksum that is checked each time it is opened.

## 8. How to continue

**Read first:** [AGENTS.md](AGENTS.md) (this version of Next.js differs from older ones), then [docs/ROLE_MATRIX.md](docs/ROLE_MATRIX.md) and [docs/FORMULAS.md](docs/FORMULAS.md).

**Rules the code follows:**

1. Pages read data through `src/data`, always with the rights of the signed-in person and always limited to the active organisation.
2. Every change goes through `memberAction`, `platformAction` or `personalAction` in `src/server/action.ts`. Changes that touch several tables are functions in the database.
3. The secret key gives full access to the database. Only invitations, the approval of a report, the count of sign-in attempts, forgotten passwords and the check at `/api/health` use it (`privilegedClient`). It also encrypts searched names in addresses.
4. Figures are calculated in `src/domain/metrics` and nowhere else. Raise `FORMULA_VERSION` when a result can change.
5. Every text exists in both languages in `src/i18n/messages`. A test compares them.
6. A page with a loading screen checks access in its layout (`src/server/gates.tsx`). Otherwise the answer is already sent as 200 before access is refused.
7. Never put a name or other personal data into an address or a log.
8. Never change a published file in `supabase/migrations`. Add a new one.

**After a change to the tables:**

```bash
npm run db:update
```

```bash
npm run db:types
```

Then describe the new columns in `docs/DATA_DICTIONARY.md`. `npm test` names the ones that are missing.

**Faster browser tests** against a running `npm run dev`:

```bash
E2E_BASE_URL=http://127.0.0.1:3000 npm run test:e2e -- tests/e2e/journey.spec.ts
```

**A trial of the server installation** on the same computer, in the folder `deploy`. It uses the ports 18443, 18080, 18000 and 15432 and does not touch the local database:

```bash
DOMAIN=localhost CERTIFICATE=trial HTTPS_PORT=18443 HTTP_PORT=18080 COMPOSE_FILE=compose.yml:compose.https.yml:compose.test.yml ./impact360.sh setup
```

```bash
./impact360.sh start
```

Then, in the folder of the project:

```bash
npm run test:server
```

The tests empty the trial and add the demonstration. Remove it with `./impact360.sh delete` in the folder `deploy`, and delete the file `.env` there.

**Next steps, in this order:**

1. Walk through the demonstration with one manager and one coach, and write down what they stumble over.
2. Let a native speaker correct the Malay texts and the example notices.
3. Install a trial on a real server and open it with the coaches' own phones.
4. Work through the other "Must" points of the production checklist, with an independent security check.
5. Choose the first item of the roadmap together with the coaches.
