# Checklist before real use

**As delivered, MJ Impact360 is tested software with fictional data, not a running service. Do not enter real participants until the points marked "Must" are done.**

This checklist helps you prepare. Completing it does not prove that you comply with a law, and it does not replace approval by your institution or a research ethics committee. Software features alone cannot give either.

Each point says who usually does it and how you can tell that it is done. "Institution" means the organisation that is responsible for the data.

## 1. What is missing for real use

These parts are not built. Decide for each one whether you can start without it.

| Missing | What it means | Needed |
| --- | --- | --- |
| A server | The folder `deploy` installs the application on a server of your own (section 4). Nobody provides that server or looks after it. | Must, for phones and for real participants |
| Copies of the backups in another place | The server makes an encrypted backup every night, but on its own disk. | Must |
| A message when it stops | The application answers at `/api/health` whether it works. Another program has to ask, and tell somebody. | Recommended |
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

[SERVER.md](SERVER.md) describes the installation step by step. It was tried out on one computer, not on a server on the internet.

- [ ] **Must. Choose where the data is stored**, with a written agreement with the provider. *Institution and technical lead.*
- [ ] **Must. Name the person who looks after the server**, and a deputy. It needs updates every month, copies of the backups, and somebody who answers when it stops. *Institution. Done when both have agreed.*
- [ ] **Must. Install the application** and go through the list "Is everything right?" in section 3 of [SERVER.md](SERVER.md). *Technical lead. Done when every line of that list is true.*
- [ ] **Must. Protect the file `deploy/.env`** and the access to the server. Whoever has either of them can read everything. Name the one or two persons who have it, and make new keys when one of them leaves. *Technical lead.*
- [ ] **Must. Keep the passphrase of the backups in two places** that are not the server. *Technical lead. Done when somebody else has found it without help.*
- [ ] **Set up email.** Without it, invitation links are passed on by hand and the person who runs the server replaces forgotten passwords. *Technical lead. Done when a test message reaches an address outside your institution, and not its folder for unwanted mail.*
  - Use an address of your own domain and ask your IT department to allow this server as a sender (SPF, DKIM and DMARC records). Otherwise many providers refuse the messages.
  - The mail server and its logs hold the addresses of staff and links that work for one hour or seven days. It needs the same care as the application.
- [ ] Let a program open `/api/health` every few minutes. *Technical lead. Done when somebody is told after you stop the application for a test.*
- [ ] If another web server stands in front, keep the addresses `/invite/...` and `/reset/...` out of its access log, and decide how long that log is kept. The installation itself keeps no access log. *Technical lead.*
- [ ] Set a monthly date for updates of the application, of Docker and of the server's own system. *Technical lead.*

**Another kind of hosting**, for example a database at Supabase and the application at another provider, is possible and was not tested. It then needs all of this:

- PostgreSQL 17 with the Supabase sign-in service and data interface. Never use the local installation: its database password and keys are the same on every computer.
- The files in `supabase/migrations`, applied in order, and no demonstration.
- The sign-in settings from `supabase/config.jsonc`. Nobody can register without an invitation, and passwords have at least 10 characters with letters and digits. Try to register and check that it is refused.
- A sign-in limit that fits. All sign-ins come from the application's server, so the sign-in service sees one address for everybody. A low limit for each address would lock out a whole training room.
- The four values `APP_URL` (with `https://`), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` from `.env.example`, without `DATABASE_URL` and `ALLOW_DEMO_SEED`. The secret key opens everything.
- `CLIENT_ADDRESS_HEADER`, if a proxy of your own writes the visitor's address into a header. Wrong passwords are then also counted for each address, not only for each account.
- A database address that only the application's server can reach.
- Automatic backups of the provider, tried out as in section 5.

## 5. Backups and recovery

- [ ] **Must. Decide two numbers:** how many hours of entered data you can afford to lose, and how many hours the application may be unavailable. *Programme manager.*
- [ ] **Must. Copy the backups to another place every day**, under another account than the server. The server makes one every night. If a day of entries is too much to lose, make more: `./impact360.sh backup` can be started by a timer. *Technical lead. Done when the copy of last night is there without anybody doing something.*
- [ ] **Must. Restore a backup on another computer before the first real participant, and again every three months.** *Technical lead. Done when all of these are true:*
  - the number of participants, assessments and reports is the same as before,
  - an administrator, a coach and a funder can sign in and see only their own records,
  - an approved report shows "Stored copy checked: it matches the approved one."
- [ ] **Must. Keep a removal list outside the database.** After a restore, remove again the details of everyone on it. See [RETENTION.md](RETENTION.md), section 6. *Organisation administrator.*
- [ ] Write a one-page recovery plan: where the backups are, who has access, which commands to run, whom to call. Print it. *Technical lead.*

Backups were tested with a changed database, an empty database, a new server with other secrets, a damaged file, a wrong passphrase, and files from an older and a newer version of the tables. On a computer without a server, `npm run db:backup` makes one by hand. It is encrypted only if you set `BACKUP_PASSPHRASE` in `.env.local`.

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

- [ ] **Must. Let someone who did not build the application check its security** on the real server. The tests here were written together with the application, and the automatic scan listed in [IMPLEMENTATION_STATUS.md](../IMPLEMENTATION_STATUS.md) finds only common mistakes. *Institution.*
- [ ] **Must. Repeat the five-minute walkthrough** ([WALKTHROUGH.md](WALKTHROUGH.md)) on the server with fictional data, then delete that data. *Programme manager.*
- [ ] **Must. Test on the coaches' own phones**, also with a weak connection. The automatic tests used browsers on a computer at phone size, not real phones. *Coach.*
- [ ] Test in Safari on an iPhone and a Mac, and in Edge. Only the engine of Safari and Firefox were tried, both on Linux. *Technical lead.*
- [ ] Let someone who uses a screen reader try enrolment, attendance and assessment. Only automatic accessibility checks were done. *Programme manager.*
- [ ] Recalculate one report by hand or in a statistics program from the exported data file. [DATA_DICTIONARY.md](DATA_DICTIONARY.md), section 2, shows how. *Researcher.*
- [ ] Check the speed if you expect more than 60 people at the same moment. On a computer with 4 processor cores, 60 people who opened a page about every three seconds got 95 of 100 pages within 0.6 seconds. With 120 people it was 3.2 seconds. A smaller server is slower. *Technical lead.*

## 8. When something goes wrong

- [ ] **Must. Write down whom to call**, with telephone numbers, for a lost phone, a wrong recipient, a stolen password or a failed server. *Institution.*
- [ ] Practise these steps once:
  1. **Stop the access.** Suspend the member, stop sharing the report, or switch the application off.
  2. **Find out what was affected.** Settings, Change history shows what was changed. Settings, Data exports shows which files were made and for how many people. If the record of readers is switched on, Settings, Change history, Participants opened shows whose pages an account opened and on which day. It does not cover lists with names.
  3. **Tell the responsible person** in your institution the same day.
  4. **Replace what was exposed.** On the server: a password with `./impact360.sh password`, a lost phone with `./impact360.sh two-step-off`, and the keys with `./impact360.sh new-keys` if somebody could have seen the file `.env`. After new keys, an old link to a search result opens the full list.
  5. **Write down** what happened, when, and what you did.
  - ⚠ VERIFY: whether and how quickly you must inform the authorities, the participants and the funder.

## 9. First day

1. Create the first platform administrator: `./impact360.sh admin person@example.org "Full Name"`.
2. Sign in, create the organisation and invite its administrator.
3. The administrator sets the retention period, the smallest group, the notices and the measures, and invites the staff.
4. The programme manager creates the programme and the cohorts and assigns coaches.
5. Enrol five people first. Compare the screen with the paper forms before you import a list.
6. Make a backup with `./impact360.sh backup` and check that the copy in the other place arrives.
