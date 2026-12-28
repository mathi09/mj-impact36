# Installation on a server

For the person who looks after the server. After this, coaches can use their phones, every visit is encrypted (HTTPS), and an encrypted backup is made every night.

You type commands into a terminal, but you do not have to know the programs behind them. Do not enter real participants before the [checklist before real use](PRODUCTION_CHECKLIST.md) is done.

**What was tested:** installing, starting, stopping, updating, a failed update, going back, restoring on a new server, a crash of every part, new keys, email over an encrypted connection, and all database and browser tests against the running installation. This was done on one Linux machine (x86-64) with a certificate for trials, a certificate from files, and nginx in front.

**What was not tested:** a real server on the internet, a real domain, and a certificate that is made automatically. Allow time for a trial with invented data.

## 1. What runs

| Part | What it does | Can be reached from outside |
| --- | --- | --- |
| `web` | Holds the certificate and passes visitors on (Caddy) | Yes, ports 80 and 443 |
| `app` | MJ Impact360 | No |
| `api`, `auth`, `rest` | Sign-in service and data interface (Supabase) | No |
| `db` | Database (PostgreSQL 17) | No |
| `backup` | Makes an encrypted backup every night | No |

They run in Docker containers and start again by themselves after a crash or a restart of the server. The data is in Docker volumes whose names begin with `impact360_`. Never remove those by hand.

## 2. What you need

- **A Linux server that is always on**, with an x86-64 processor. For a pilot, 2 processor cores, 4 GB of memory and 30 GB of free disk space should be enough. That is an estimate: the tests ran with 4 cores and 16 GB, where the application needed about 1 GB in use and 1.6 GB more for a minute during an update.
- **Docker Engine 25 or newer with its Compose plugin**, and `git`. The Docker package of an older Linux system can be too old. In that case follow the installation page of Docker for your system.
- **A name for the site**, such as `impact360.example.org`. Ask whoever manages the domain for an A record that leads to the address of the server. Do not add an AAAA record: visitors with IPv6 addresses would all look like one visitor, and the wrong passwords of one would count for all.
- **Ports 80 and 443 open** in the firewall, for visitors from the internet if coaches use mobile data. Nothing else has to be open except your own access to the server.
- **Another place for copies of the backups**, not on this server.

Your institution decides where participant data may be stored. See section 2 of the [checklist](PRODUCTION_CHECKLIST.md).

## 3. Install

1. Get the files. If the repository is private, give the server a key that can only read it.

   ```bash
   git clone <address of this repository> mj-impact360
   ```

   ```bash
   cd mj-impact360/deploy
   ```

2. Set it up.

   ```bash
   ./impact360.sh setup
   ```

   It asks for the address of the site and where the certificate comes from:

   | Answer | Choose it when |
   | --- | --- |
   | 1, automatic | The server can be reached from the internet. The certificate is made and renewed by itself. |
   | 2, files | Your IT department gives you a certificate. Put it into the folder `certificates` as `certificate.pem` (with the certificates it depends on) and `key.pem`. |
   | 3, another web server | A web server that you already have takes care of HTTPS. See section 8. |
   | 4, trial | You only want to look at it. Browsers show a warning. The address may be a number such as `192.168.1.10`, so phones in the same network can open it. |

   Then it builds the application and makes the secrets. It shows the **passphrase of the backups**. Write it down and keep it somewhere else than on this server. Without it, nobody can open a backup.

3. Start it. The first time it downloads about 800 MB.

   ```bash
   ./impact360.sh start
   ```

4. Create the first platform administrator. It asks for a password.

   ```bash
   ./impact360.sh admin person@example.org "Full Name"
   ```

5. Open the address in a browser, sign in, and set up two-step sign-in for this account under your name, Account. Then add the organisation and invite its administrator.

For the trial, make an organisation with invented names. To begin again with empty tables afterwards, run `./impact360.sh delete`, remove the backups of the trial from the folder `backups`, and repeat steps 3 to 5.

### On the coaches' phones

Coaches open the address in the browser of the phone and sign in. An icon on the home screen saves them typing the address: in Chrome choose "Add to Home screen" from the menu, in Safari choose Share and then "Add to Home Screen". The names of these entries can differ from version to version. It is the same application with the same sign-in, and it still needs an internet connection.

### Is everything right?

- `./impact360.sh status` says that the application works.
- A phone opens the address over mobile data without a warning.
- The address with `http://` leads to the one with `https://`.
- You restored a backup once (section 6).
- Somebody is told when the application stops. The address `/api/health` answers 200 while everything works and 503 otherwise. Let another computer or a monitoring service open it every few minutes, for example with:

  ```bash
  curl --fail --silent --max-time 15 https://impact360.example.org/api/health || echo "MJ Impact360 does not answer"
  ```

## 4. Email

Without a mail server the application works, and you pass links for invitations on yourself. To send them by email, enter the `SMTP_` values and `MAIL_FROM` in the file `deploy/.env`. Your IT department or email provider knows them. Port 465 or 587 is right for most. Send one message to an address outside your institution:

```bash
./impact360.sh mail-test person@example.org
```

If it arrives, start the application with the new settings:

```bash
./impact360.sh start
```

## 5. Commands

Run them in the folder `deploy`.

| Command | What it does |
| --- | --- |
| `./impact360.sh status` | Shows what is running, the newest backup and the free space |
| `./impact360.sh logs` | Shows the last messages. Add a part to see only that one: `logs app` |
| `./impact360.sh start`, `stop` | Starts and stops everything. The data stays. After a change in `.env`, `start` is enough. |
| `./impact360.sh restart` | Starts the application and the web server again, for example with a new certificate |
| `./impact360.sh admin <email> "<name>"` | Creates a platform administrator |
| `./impact360.sh password <email>` | Sets a new password for somebody who cannot sign in |
| `./impact360.sh two-step-off <email>` | Switches two-step sign-in off for somebody who lost the phone. Asks first. |
| `./impact360.sh mail-test <email>` | Sends one test message |
| `./impact360.sh backup` | Makes a backup now |
| `./impact360.sh restore <file>` | Replaces everything with a backup. Asks first. |
| `./impact360.sh update` | Installs the version in this folder. Makes a backup first. |
| `./impact360.sh new-keys` | Replaces the keys for sessions. Asks first. Everyone signs in again. |
| `./impact360.sh demo` | Deletes everything and adds the fictional demonstration. Switched off unless you allow it (section 11). |
| `./impact360.sh delete` | Deletes the application and its data from this server. Asks first. Backups stay. |

Before you use `password` or `two-step-off`, make sure that you are speaking with the right person: in person, or by calling a number that you already have.

## 6. Backups

A backup is made every night at 02:30, Malaysian time, and before every update. It is one encrypted file in `deploy/backups`. Files older than 30 days are removed, but never the newest seven. You can change the folder, the time and the number of days in `deploy/.env`. The platform administrator sees the time of the last backup on the page Organisations, with a warning when it is more than two days old.

**Copy them to another place every day.** A backup on the same server does not help when the server is lost. It is best when the other computer fetches them, because then somebody who breaks into the server cannot delete the copies:

```bash
rsync --archive --ignore-existing person@impact360.example.org:mj-impact360/deploy/backups/ impact360-backups/
```

**Keep the passphrase in two places**, for example in the password manager of the institution and in a sealed envelope. If you ever change `BACKUP_PASSPHRASE`, keep the old one as long as you keep the older files.

### Put a backup back

```bash
./impact360.sh restore backups/<file>
```

Everything that was entered after the backup is lost. Everyone has to sign in again. Personal details that were removed after the backup was made are back: remove them again with the help of your removal list ([RETENTION.md](RETENTION.md), section 6). When something does not fit, nothing is changed.

### Move to another server, or practise for the day it is lost

1. Install the application on the other server (section 3, steps 1 to 3). Leave out the administrator: the accounts come with the backup.
2. Copy the newest backup to it and restore it there. It asks for the passphrase of the old server.
3. Compare the number of participants and reports, and sign in as an administrator, a coach and a funder.

In the tests this took a few minutes, and every participant, account and phone for two-step sign-in was the same as before. Practise it before the first real participant and every three months.

## 7. Updates

New versions bring corrections, also for the programs underneath. Set a date each month and read what changed first.

```bash
git pull
```

```bash
./impact360.sh update
```

It builds the new version, makes a backup, changes the tables and starts again. Visitors see a short notice in both languages for some seconds. Text that somebody is typing at that moment stays on the screen and can be saved again. When the database itself is renewed as well, pages cannot be loaded for a few seconds before that, and "Try again" works afterwards.

If a change of the tables fails, it is undone and the earlier version keeps running.

**Back to the earlier version.** Take the earlier version of the files, install it, and put back the backup that the update made. Everything entered since then is lost.

```bash
git checkout <earlier version>
```

```bash
./impact360.sh update
```

```bash
./impact360.sh restore backups/<file made by the update>
```

The server itself needs updates too. Switch on automatic security updates of the Linux system and update Docker with it.

## 8. Another web server in front

If a web server already uses ports 80 and 443, choose answer 3 during the setup. The application then listens on `127.0.0.1:8080` only, and your web server passes visitors on. This is a tested example for nginx:

```nginx
server {
    listen 443 ssl;
    server_name impact360.example.org;
    ssl_certificate     /path/to/certificate.pem;
    ssl_certificate_key /path/to/key.pem;
    client_max_body_size 5m;
    # Links to invitations and new passwords hold a secret.
    access_log off;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header X-Forwarded-For $remote_addr;
    }
}
```

- Send visitors of `http://` to `https://` yourself.
- For another port, add `HTTP_PORT=` with the number to `deploy/.env`. If your web server is on another machine, add `HTTP_ADDRESS=` with the address of this server in the internal network, and let the firewall admit only that web server to the port. The application believes what it says about the address of a visitor.

## 9. Keep it safe

- **The file `deploy/.env` opens everything**: every record, every account and every backup. Only its owner can read it. Never send it by email or chat.
- If somebody may have seen it, run `./impact360.sh new-keys` and enter a new `BACKUP_PASSPHRASE` of at least 16 characters. The passwords of the database in this file only work from inside the server.
- Let only one or two named persons sign in to the server, each with a key of their own and not with a password. Whoever may use Docker on it can read everything.
- The logs hold no names, email addresses, links or addresses of visitors. This was checked after all tests. Each part keeps at most 50 MB.
- Before a server is given back, run `./impact360.sh delete` and remove the backups and the file `.env`.

## 10. When something does not work

| What you see | What to do |
| --- | --- |
| "Docker is not running, or you may not use it" | Start Docker, or put `sudo` in front of the command. Then use `sudo` every time. |
| "Not everything started" | `./impact360.sh logs` shows the reason, usually in the last lines of one part. |
| Browsers warn about the certificate (answer 1) | The address does not lead to this server yet, or port 80 or 443 is closed. `./impact360.sh logs web` shows what the certificate service answered. After a correction, run `./impact360.sh restart`. |
| `web` does not start (answer 2) | `certificate.pem` and `key.pem` do not belong together, or one is damaged. |
| "The application is being updated or restarted" does not go away | `./impact360.sh status` shows which part is missing. |
| Every form says that the connection was lost | The address in the browser is not the one in `APP_URL`. Correct the values at the top of `deploy/.env`. |
| `backup` is "unhealthy" | No backup was made for more than a day. `./impact360.sh logs backup` shows why. Usually the disk is full or the folder belongs to somebody else. |
| "The passphrase does not fit this backup" | The file comes from a server with another passphrase, or it was changed. |
| "This backup was made with a newer version" | Install that version first, then restore. |
| No email arrives | `./impact360.sh mail-test person@example.org` shows the answer of the mail server. |

## 11. Show the demonstration on phones

A separate installation can show the fictional demonstration, so that coaches try their screens on their own phones before anything real is entered. A Linux computer in the same network is enough: choose answer 4 during the setup and give the number of that computer as the address. The phones then show a warning about the certificate, which you have to accept.

Never use this installation for real people. The command in step 2 deletes everything that is there, your own account included.

1. Add this line to `deploy/.env`:

   ```bash
   ALLOW_DEMO_SEED=true
   ```

2. Add the demonstration. It asks for a password for all of its accounts, because everybody in the network can open the page. Then it lists the accounts.

   ```bash
   ./impact360.sh demo
   ```

Run the same command again on the day of a presentation. The dates count from the day it runs. It refuses if somebody has added an organisation that is not marked "Demonstration only".
