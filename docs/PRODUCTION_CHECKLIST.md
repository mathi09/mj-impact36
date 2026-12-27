# Checklist before real use

**As delivered, MJ Impact360 is a tested local pilot with fictional data. Do not enter real participants until the points marked "Must" are done.**

This checklist helps you prepare. Completing it does not prove that you comply with a law, and it does not replace approval by your institution or a research ethics committee. Software features alone cannot give either.

Each point says who usually does it and how you can tell that it is done. "Institution" means the organisation that is responsible for the data.

## 1. What is missing for real use

These parts are not built. Decide for each one whether you can start without it.

| Missing | What it means | Needed |
| --- | --- | --- |
| Access from other devices | The application answers only on the computer it runs on. A coach's phone can reach it only after it is installed on a server (section 4). | Must, for field work |
| Automatic backups | `npm run db:backup` copies the local database by hand. | Must |
| Monitoring | The application answers at `/api/health` whether it works, but nothing sends you a message. | Recommended |
| Participants under 18 | There is no consent by a parent or guardian. Age bands start at 18. | Do not enrol anyone under 18 |

## 2. Responsibility and approval

- [ ] **Must. Name the responsible organisation** and one person who answers questions about the data. If a university, an NGO and a funder work together, write down who decides what. *Institution. Done when it is in the agreement or project file.*
- [ ] **Must. Get advice on data protection.** *Institution, with its data protection officer or legal office. Done when you have a written answer.*
  - ⚠ VERIFY: whether the Personal Data Protection Act 2010, with the amendments made in 2024, applies to your organisation and to this programme. Ask about its scope, because the answer can differ between a company, a university, a government agency and an NGO.
  - ⚠ VERIFY: if it applies, whether you must register, appoint a data protection officer, and report a data breach within a fixed time.
  - ⚠ VERIFY: whether participant data may be stored on a server outside Malaysia, and under which conditions.
- [ ] **Must, if results are used for research. Get research ethics approval before the first data is collected.** The application does not ask whether you have it, and a research permission from a participant does not replace it. *Principal researcher. Done when the approval number is in the project file.*
  - ⚠ VERIFY: which committee is responsible, whether your monitoring data counts as research data, and whether data collected before approval may be used.
- [ ] **Must. Check the funder's agreement.** Agree what the funder receives, how small a group may be shown, and who may publish results. *Programme manager. Done when the smallest group size in Settings, Organisation matches the agreement.*

## 3. Participants and permissions

- [ ] **Must. Replace the example notices.** Settings, Permission notices holds example texts in English and Bahasa Melayu. Add the name of your organisation, who receives the data, how long it is kept, and whom to contact. *Institution. Done when a new version of all five notices is in use.*
- [ ] **Must. Let a fluent speaker of Bahasa Melayu read the notices, the assessment questions and the screens.** The Malay text was not reviewed by a native speaker. *Programme manager. Done when corrections are entered.*
- [ ] **Must. Decide what you really need.** District, age band, sector, stage, phone number and all business values are optional. Leave out what you will not use. *Programme manager.*
- [ ] **Must. Set the retention period** and name the person who does the review. See [RETENTION.md](RETENTION.md). *Institution.*
- [ ] **Must. Prepare the signed forms.** The application records the answer, the date, the notice version and who recorded it. It does not store a signature. *Programme manager.*
- [ ] Try the notices with two or three people from the target group. Can they say in their own words what they agreed to? *Coach.*

## 4. Server and settings

These steps were not tested, because this pilot ran only on a local computer.

- [ ] **Must. Choose where the data is stored**, with a written agreement with the provider. *Institution and technical lead.*
- [ ] **Must. Create a new database.** It needs PostgreSQL 17 with the Supabase sign-in service and data interface, either hosted by Supabase or on your own server. Do not use the local installation: its database password and keys are the same on every computer. *Technical lead.*
- [ ] **Must. Apply the files in `supabase/migrations` in order** and do not run the demo script. *Technical lead. Done when every file is listed as applied.*
- [ ] **Must. Copy the sign-in settings** from `supabase/config.jsonc`: nobody can register without an invitation, and passwords have at least 10 characters with letters and digits. *Technical lead. Done when a registration request is refused.*
- [ ] **Must. Adjust the sign-in limit of the sign-in service.** All sign-ins come from the application's server, so the service sees one address for everybody. A low limit per address would lock out a whole training room. *Technical lead.*
- [ ] **Must. Use HTTPS.** Set `APP_URL` to the full address starting with `https://`. Session cookies are then sent over HTTPS only. *Technical lead. Done when the plain `http://` address leads to `https://`.*
- [ ] **Must. Set the four required values** from `.env.example` on the server: `APP_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`. Leave out `DATABASE_URL` and `ALLOW_DEMO_SEED`. *Technical lead.*
- [ ] **Must. Protect `SUPABASE_SECRET_KEY`.** Whoever has it can read everything. Keep it in a password manager, never in email or chat, and replace it when someone who knew it leaves. *Technical lead.*
- [ ] Limit the database address to the application's server. *Technical lead.*
- [ ] If the server stands behind a proxy of your own, set `CLIENT_ADDRESS_HEADER` to the header in which that proxy writes the visitor's address. Wrong passwords are then also counted for each address, not only for each account. *Technical lead.*
- [ ] **Set up email** with the `SMTP_` values and `MAIL_FROM` from `.env.example`. Without it, invitation links are passed on by hand and the person who runs the server replaces forgotten passwords. *Technical lead. Done when `npm run mail:test` reaches an address outside your institution and not its folder for unwanted mail.*
  - Use an address of your own domain and ask your IT department to allow this server as a sender (SPF, DKIM and DMARC records). Otherwise many providers refuse the messages.
  - The mail server and its logs hold the addresses of staff and links that work for one hour or seven days. It needs the same care as the application.
- [ ] Let a program open `/api/health` every few minutes. It answers 200 while the application, the database and the sign-in service work, and 503 otherwise. *Technical lead. Done when somebody is told after you stop the database for a test.*
- [ ] Keep the addresses `/invite/...` and `/reset/...` out of the server's access log. An invitation works once and for seven days, a link for a new password once and for one hour. *Technical lead.*
- [ ] Decide how long server logs are kept. The application writes error codes only, but a web server usually records IP addresses. *Technical lead.*
- [ ] Set a monthly date for updates: `npm audit`, `npm update`, then all tests. *Technical lead.*

## 5. Backups and recovery

- [ ] **Must. Decide two numbers:** how many hours of entered data you can afford to lose, and how many hours the application may be unavailable. *Programme manager.*
- [ ] **Must. Set up automatic, encrypted backups** that meet these numbers, stored in another place and under another account than the database. *Technical lead.*
- [ ] **Must. Restore a backup into an empty database before the first real participant, and again every three months.** *Technical lead. Done when all of these are true:*
  - the number of participants, assessments and reports is the same as before,
  - an administrator, a coach and a funder can sign in and see only their own records,
  - an approved report shows "Stored copy checked: it matches the approved one."
- [ ] **Must. Keep a removal list outside the database.** After a restore, remove again the details of everyone on it. See [RETENTION.md](RETENTION.md), section 6. *Organisation administrator.*
- [ ] Write a one-page recovery plan: where the backups are, who has access, which commands to run, whom to call. Print it. *Technical lead.*

For the local installation, `npm run db:backup` writes one file and `npm run db:restore -- backups/<file>` puts it back. Both were tested with a changed database, an empty database, a damaged file and a file from another version of the tables. The files are not encrypted.

## 6. People and access

- [ ] **Must. One account for each person.** Shared accounts make the change history worthless. *Organisation administrator.*
- [ ] **Must. At least two organisation administrators**, so that one absence does not stop approvals or removals. *Institution.*
- [ ] **Must. Decide who may approve a report.** If a second person has to approve, switch on "A second person approves each report" in Settings, Organisation. You then need at least two people who may submit and approve. *Institution.*
- [ ] **Must. Decide whether to record who opens a participant** (Settings, Organisation). It helps to find out what was seen after an incident, and it also records the work of your staff. Tell them first. *Institution.*
  - ⚠ VERIFY: whether your institution has rules on recording the activity of employees, and whether the staff have to be informed in writing.
- [ ] **Must. Decide who has to use two-step sign-in** (Settings, Organisation). Start with the administrators, and with the platform administrators at the bottom of the page Organisations. *Institution. Done when People and access shows "On" for each of them.*
- [ ] Ask everyone with two-step sign-in to add a second device, and decide who may switch it off for a lost phone. That person must check who is asking. *Institution.*
- [ ] **Must. Suspend accounts on the day someone leaves** (Settings, People and access). *Organisation administrator.*
- [ ] Review the list of members every three months, and the list of platform administrators every year. *Organisation administrator, platform administrator.*
- [ ] Phones: screen lock on, no shared phones, sign out after use. *Coach.*
- [ ] Teach staff where names must not be written: summaries of group sessions, reasons, evidence references, report texts and file names. *Programme manager.*

A platform administrator cannot open participant records in the application. Anyone with the secret key or the database password can still read everything. Choose that person with care.

## 7. Trial before opening

- [ ] **Must. Let someone who did not build the application check its security** on the real server. The tests here were written together with the application. *Institution.*
- [ ] **Must. Repeat the five-minute walkthrough** ([WALKTHROUGH.md](WALKTHROUGH.md)) on the server with fictional data, then delete that data. *Programme manager.*
- [ ] **Must. Test on the coaches' own phones**, also with a weak connection. The automatic tests used Chromium at phone size, not real phones. *Coach.*
- [ ] Test in Safari, Firefox and Edge. *Technical lead.*
- [ ] Let someone who uses a screen reader try enrolment, attendance and assessment. Only automatic accessibility checks were done. *Programme manager.*
- [ ] Recalculate one report by hand or in a statistics program from the exported data file. [DATA_DICTIONARY.md](DATA_DICTIONARY.md), section 2, shows how. *Researcher.*
- [ ] Check the speed if you expect more than a few hundred participants in one programme. No load test was done. *Technical lead.*

## 8. When something goes wrong

- [ ] **Must. Write down whom to call**, with telephone numbers, for a lost phone, a wrong recipient, a stolen password or a failed server. *Institution.*
- [ ] Practise these steps once:
  1. **Stop the access.** Suspend the member, stop sharing the report, or switch the application off.
  2. **Find out what was affected.** Settings, Change history shows what was changed. Settings, Data exports shows which files were made and for how many people. If the record of readers is switched on, Settings, Change history, Participants opened shows whose pages an account opened and on which day. It does not cover lists with names.
  3. **Tell the responsible person** in your institution the same day.
  4. **Replace what was exposed:** passwords with `npm run user:password`, a lost phone with `npm run user:two-step`, and the secret key if it could have been seen. After a new key, an old link to a search result opens the full list.
  5. **Write down** what happened, when, and what you did.
  - ⚠ VERIFY: whether and how quickly you must inform the authorities, the participants and the funder.

## 9. First day

1. Create the first platform administrator: `npm run platform:admin -- person@example.org "Full Name"`.
2. Sign in, create the organisation and invite its administrator.
3. The administrator sets the retention period, the smallest group, the notices and the measures, and invites the staff.
4. The programme manager creates the programme and the cohorts and assigns coaches.
5. Enrol five people first. Compare the screen with the paper forms before you import a list.
6. Make a backup and check that it is there.
