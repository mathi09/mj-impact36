# MJ Impact360

Community Programme Monitoring and Evaluation

A web application for community programmes that train and coach people, in English and Bahasa Melayu. It answers three questions:

- Who attended training, and who needs a follow-up call this week?
- Among the people assessed both before and after training, how much did scores change?
- What evidence can go into a funder report, and what is still unknown?

**Status:** version 0.2.0, tested with fictional data. You can try it out on your own computer, or [install it on a server](docs/SERVER.md) so that coaches can use their phones. Do not enter real participants before you have worked through the [checklist before real use](docs/PRODUCTION_CHECKLIST.md). What works, what does not, and how it was tested is listed in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

![Overview for a programme manager: 24 enrolled, 83.33% matched assessments, mean gain 4.55 points, 3 overdue actions](docs/images/overview.png)

| On a coach's phone | What a funder sees |
| --- | --- |
| <img src="docs/images/follow-ups-phone.png" alt="My follow-ups with overdue actions" width="260"> | <img src="docs/images/funder-report.png" alt="Approved report, funder copy" width="560"> |

Everything runs on a computer or server of your own. No cloud account, paid service or AI key is needed.

## Set up on your computer

This is for trying the application out, for a demonstration, and for changing it. For phones and for real use, see [Install it on a server](#install-it-on-a-server).

You need:

- [Node.js](https://nodejs.org) 22 or newer
- [Docker](https://www.docker.com), started
- About 6 GB of free disk space, and an internet connection for the first two steps

Open a terminal in this folder and run these commands one after the other.

1. Install the packages.

   ```bash
   npm ci
   ```

2. Start the local database. The first start downloads about 840 MB, which takes 3.4 GB on the disk.

   ```bash
   npm run db:start
   ```

3. Write the local settings to `.env.local`. The file is private and is never committed.

   ```bash
   npm run env:local
   ```

4. Add the demonstration.

   ```bash
   npm run seed:demo
   ```

5. Start the application.

   ```bash
   npm run dev
   ```

Open **http://127.0.0.1:3000**. The first visit to each page takes a few seconds while it is prepared.

In this installation the application and the database answer only on this computer. Other devices on the same network cannot reach them. To check this for the database, run `docker ps`: every address in the column PORTS must begin with `127.0.0.1:`. Ports without an address are not open.

## Sign in

The password of every demonstration account is `Demo-Kedah-360`.

| Role | Email address | Sees |
| --- | --- | --- |
| Programme manager | `farah@seripadi.example` | The whole programme. Start here. |
| Coach, English | `meiling@seripadi.example` | Cohort KDEP-A only |
| Coach, Bahasa Melayu | `kavitha@seripadi.example` | Cohort KDEP-B only |
| Organisation administrator | `rohana@seripadi.example` | Everything in the organisation, with approval and settings |
| Funder | `daniel@tabungcontoh.example` | One approved report |
| Platform administrator | `platform@impact360.example` | Organisations and their administrators, no participants |
| Manager of a second organisation, Bahasa Melayu | `hajar@bayu.example` | Only the other organisation, to show that the two are separate |

Then follow the [five-minute walkthrough](docs/WALKTHROUGH.md).

## Every day

After a restart of the computer, start Docker and then:

```bash
npm run db:start
```

```bash
npm run dev
```

Stop the application with Ctrl+C. Stop the database with the next command. Your data stays.

```bash
npm run db:stop
```

## Start the demonstration again

```bash
npm run demo:reset
```

This empties the local database and adds the demonstration again. It asks first, and it refuses if the database holds an organisation that is not marked as fictional. Do this before you show the demonstration, because its dates are set relative to the day it was added. "Due today" is only true on that day.

## Update from an earlier version

Your data stays. Stop the application with Ctrl+C, download the new version, and open a terminal in its folder. Then run these commands one after the other.

1. Install the packages.

   ```bash
   npm ci
   ```

2. Start the database. It is the same one as before, also when the new version is in another folder.

   ```bash
   npm run db:start
   ```

3. Save a copy of your data.

   ```bash
   npm run db:backup
   ```

4. Bring the database to the new version. It restarts once.

   ```bash
   npm run db:update
   ```

5. Write the local settings. A new folder has none yet.

   ```bash
   npm run env:local
   ```

Then start the application with `npm run dev`. If you only have the demonstration, run `npm run demo:reset` before that. It brings fresh dates and the examples that are new.

A server is updated in another way: see [docs/SERVER.md](docs/SERVER.md).

## Install it on a server

[docs/SERVER.md](docs/SERVER.md) explains it step by step. You need a Linux server with Docker and a name for the site. One command asks for the few settings, makes the secrets and starts everything:

- HTTPS, with a certificate that is made automatically, one from your IT department, or your own web server in front
- an encrypted backup every night, and before every update
- updates that are undone when they fail

Coaches can put the application on the home screen of their phones. To let them try it first, a separate installation can show the fictional demonstration ([section 11](docs/SERVER.md#11-show-the-demonstration-on-phones)).

It was tested on one computer and not on a server on the internet.

## Commands

These are for your own computer. The commands of a server are in [docs/SERVER.md](docs/SERVER.md), section 5.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the application for local use |
| `npm run build`, then `npm start` | Builds and starts the faster production version |
| `npm run db:start`, `npm run db:stop` | Starts and stops the local database |
| `npm run db:update` | Restarts the local database with the settings of a newer version and adds its tables and rules. Your data stays. |
| `npm run db:reset` | Deletes all data and builds the tables again. Asks first. |
| `npm run db:delete` | Removes the local database from this computer. Asks first. |
| `npm run db:backup` | Saves the local database to the folder `backups`, encrypted if you set `BACKUP_PASSPHRASE` in `.env.local` |
| `npm run db:restore -- backups/<file>` | Puts a saved database back, also one from an older version. Asks first. |
| `npm run db:types` | Updates the TypeScript types after a change to the tables |
| `npm run env:local` | Writes the settings of the local database to `.env.local` |
| `npm run seed:demo` | Adds the demonstration to an empty database |
| `npm run demo:reset` | Empties the database and adds the demonstration again |
| `npm run platform:admin -- person@example.org "Full Name"` | Creates a platform administrator |
| `npm run user:password -- person@example.org` | Sets a new password for someone who forgot it |
| `npm run user:two-step -- person@example.org` | Switches off two-step sign-in for someone who lost the phone. Asks first. |
| `npm run mail:catch` | Shows messages on this computer and delivers none, for trying out email |
| `npm run mail:test -- person@example.org` | Sends one real test message with the mail settings in `.env.local` |
| `npm run texts:export`, `npm run texts:import` | Lets somebody correct the Malay texts in a spreadsheet (see [Correct the Malay texts](#correct-the-malay-texts)) |
| `npm run build:tools` | Packs the maintenance commands for the server. The installation does this by itself. |

## Tests

| Command | What it checks | Needs |
| --- | --- | --- |
| `npm run lint` and `npm run typecheck` | Code style and types | Nothing |
| `npm test` | Calculations, import, export, reports, wording in both languages, the data dictionary | Nothing |
| `npm run test:integration` | Access rules, workflow and demonstration figures in the database | Database with the demonstration |
| `npm run test:e2e` | Complete journeys in a browser. Builds the application and starts it by itself on port 3100, and once more on port 3101 with a mail catcher and a connection that a test can break. No message leaves the computer. | Database with the demonstration, and a test browser |
| `npm run test:server` | The same database and browser tests against a trial of the server installation, over HTTPS | A trial installation. [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md), section 8, shows how to make one. |

The browser tests need a test browser once on each computer:

```bash
npx playwright install chromium
```

The tests create their own organisations and delete them afterwards. They were run on Linux with Chromium. How far other browsers were tried stands in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md), sections 1 and 6.

## Your own organisation

1. Start with an empty database: run `npm run db:reset`.
2. Create the first platform administrator:

   ```bash
   npm run platform:admin -- person@example.org "Full Name"
   ```

3. Sign in, add the organisation and invite its administrator. The application shows an invitation link that you pass on yourself. With a mail server it sends the link as well (see [Email](#email)).
4. The administrator opens the link, checks the list of districts under Settings, Organisation (it starts with the districts of Kedah), creates a programme with its cohorts, and invites managers and coaches.

For anything other than a trial with invented data, read the [checklist before real use](docs/PRODUCTION_CHECKLIST.md) first.

## Email

Email is optional and switched off as delivered. With a mail server, the application sends:

- invitations, in English and Bahasa Melayu
- a link for a new password, for somebody who forgot it
- a notice to the owner of an account when the password or a device for two-step sign-in changed

It sends nothing to participants, no reminders, and no names or results of participants.

**Try it without sending anything.** This command takes every message, shows it at `http://127.0.0.1:8025` and delivers none. It also prints the settings to put into `.env.local`. Start the application again afterwards.

```bash
npm run mail:catch
```

**Use a real mail server.** Enter the `SMTP_` values and `MAIL_FROM` in `.env.local`. Your IT department or email provider knows them. Then send one message to yourself:

```bash
npm run mail:test -- person@example.org
```

## Correct the Malay texts

No native speaker has read the Malay texts yet. Somebody who reads Malay well can correct them without programming. There are about 2,000 texts with 10,300 words. Reading both languages side by side takes about two hours, and correcting takes longer.

1. Make the spreadsheet `malay-texts.csv`:

   ```bash
   npm run texts:export
   ```

2. The reviewer opens it and writes a better text into the column "Better wording". Empty means that the text is right. Questions go into the column "Remark". Parts in curly brackets, such as `{n}`, have to stay in the text.
3. Save it as CSV UTF-8 and read it back in. Nothing is changed if a row does not fit, and the command says which one:

   ```bash
   npm run texts:import -- malay-texts.csv
   ```

4. Run `npm test`, then look at the pages.

The permission notices, the assessment questions and the names of the measures are not in this file. An administrator changes them under Settings and Assessment templates.

## When something does not work

| What you see | What to do |
| --- | --- |
| "Docker is not running" | Start Docker and wait until it is ready. |
| "The sign-in service cannot be reached" | The database is not running, or it is from an earlier version. Run `npm run db:start`. It says so if `npm run db:update` is needed as well. |
| "Missing or invalid settings" | Run `npm run env:local`, then start the application again. |
| "Too many attempts" | Wait as long as the message says. |
| The database does not start because a port is in use | Another Supabase project is probably running. Stop it, or change the ports in `supabase/config.jsonc` and run `npm run env:local` again. |
| The application starts on another port than 3000 | Another program uses port 3000. Stop that program. Invitation links always use the address in `APP_URL`. |
| Everything in the demonstration is overdue | Run `npm run demo:reset`. |
| A user forgot the password | With email, the user presses "Forgot your password?" on the sign-in page. Without email, run `npm run user:password -- person@example.org`. |
| An invitation does not arrive by email | Copy the link that is shown after inviting and pass it on. Then check the settings with `npm run mail:test -- person@example.org`. |
| A user lost the phone with the sign-in code | Make sure that you are speaking with the right person, then run `npm run user:two-step -- person@example.org`. |

## How it is built

- **Next.js, TypeScript and Tailwind CSS.** Pages are built on the server. The browser never receives a database key.
- **Supabase on your computer or server:** PostgreSQL 17, sign-in and a data interface.
- **Two layers of access rules.** The server checks role and organisation on every page and action. The database checks them again with row-level security, so a changed address or a direct request does not help.
- **One calculation module.** Dashboard, report and data file use the same code in `src/domain/metrics`, so they cannot disagree.
- **Approved reports are stored copies.** Later corrections do not change them. A funder can open only the funder copy, in which small groups are already left out.

| Folder | Content |
| --- | --- |
| `src/app` | Pages |
| `src/components` | Building blocks of the pages |
| `src/domain` | Calculations, report texts, import and export, without any database access |
| `src/data` | Database queries |
| `src/server` | Sign-in, access checks and all changes to data |
| `src/i18n` | Texts in English and Bahasa Melayu |
| `supabase/migrations` | Tables, access policies and database functions |
| `scripts` | Demonstration and maintenance commands |
| `deploy` | Installation on a server |
| `tests` | Unit, database and browser tests |

## Documents

| Document | For |
| --- | --- |
| [Five-minute walkthrough](docs/WALKTHROUGH.md) | Programme manager |
| [Installation on a server](docs/SERVER.md) | Whoever looks after the server |
| [Role matrix](docs/ROLE_MATRIX.md) | Who may see and do what |
| [Formula notes](docs/FORMULAS.md) | How every figure is calculated, with worked examples |
| [Data dictionary](docs/DATA_DICTIONARY.md) | Data files, import, coded lists and database tables |
| [Retention and removal](docs/RETENTION.md) | Organisation administrator |
| [Checklist before real use](docs/PRODUCTION_CHECKLIST.md) | Institution and technical lead |
| [Roadmap](docs/ROADMAP.md) | Later enhancements and the index research project |
| [Build plan](docs/PLAN.md) | Decisions made at the start |
| [Implementation status](IMPLEMENTATION_STATUS.md) | What works, what does not, and how to continue |

## Licence

No licence has been chosen for this project yet. Until there is one, others may read the code but have no clear permission to use it. The packages it uses are open source and keep their own licences. The typeface Atkinson Hyperlegible Next is included with its licence in the folder of the font.
