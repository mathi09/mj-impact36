#!/usr/bin/env bash
# The commands of the person who runs MJ Impact360 on a server. docs/SERVER.md explains them.
set -euo pipefail

started_in=$PWD
cd "$(dirname "$(readlink -f "$0")")"
# Docker does not notice a new file with settings. These are part of what it compares, so the web server that needs it starts again.
export WEB_SETTINGS API_SETTINGS
WEB_SETTINGS=$(cksum < caddy/web.caddyfile)
API_SETTINGS=$(cksum < caddy/api.caddyfile)

say() { printf '%s\n' "$@"; }
die() { printf '%s\n' "$*" >&2; exit 1; }
value() { sed -n "s/^$1=//p" .env | tail -1; }
compose() { docker compose "$@"; }
# Starts services and waits until they work.
up() { compose up --detach --wait "$@" || die "Not everything started. Look for the reason with: ./impact360.sh logs"; }
# Without a line for every container, so that the messages of the command itself stand out.
quietly() { compose --progress quiet "$@"; }
# A command that runs once, beside the application.
tool() { quietly run --rm tools "$@"; }

usage() {
  cat <<'TEXT'
Use: ./impact360.sh <command>

  setup                        Asks for the address of the site and makes the secrets
  start                        Starts everything and brings the tables up to date
  stop                         Stops everything. The data stays
  restart                      Starts the application and the web server again, for example with a new certificate
  status                       Shows what is running, the newest backup and the space on the disk
  logs [service]               Shows the last messages of all services or of one of them

  admin <email> "<name>"       Creates a platform administrator
  password <email>             Sets a new password for somebody who cannot sign in
  two-step-off <email>         Switches two-step sign-in off for somebody who lost the phone
  mail-test <email>            Sends one message, to test the mail settings

  backup                       Makes a backup now. One is made every night anyway
  restore <file>               Replaces everything with a backup
  update                       Installs the version of the application in this folder. Makes a backup first
  demo                         Deletes everything and adds the fictional demonstration. Off unless .env allows it
  new-keys                     Replaces the keys for sessions. Everyone has to sign in again
  delete                       Deletes the application and all its data from this server
TEXT
}

need_docker() {
  local version
  version=$(docker version --format '{{.Server.Version}}' 2>/dev/null) || die "Docker is not running, or you may not use it. Try again with sudo, or start Docker."
  [ "${version%%.*}" -ge 25 ] || die "Docker $version is too old. Install version 25 or newer."
  docker compose version >/dev/null 2>&1 || die "Docker is here, but its Compose plugin is not. Install the package docker-compose-plugin."
}
need_setup() {
  need_docker
  [ -f .env ] || die "This server is not set up yet. Run: ./impact360.sh setup"
  # The programs that read these run under other names. No secret is in them.
  chmod a+r caddy/*.caddyfile database-roles.sql 2>/dev/null || true
  # Docker would make a missing folder for somebody else.
  mkdir -p "$(value BACKUP_FOLDER)" || die "The folder for backups cannot be made. Make it yourself, or change BACKUP_FOLDER in $PWD/.env."
}
confirm() {
  [ "${2:-}" = --yes ] && return
  read -rp "Type \"$1\" to continue: " answer
  [ "$answer" = "$1" ] || die "Nothing was changed."
}

setup() {
  need_docker
  [ -e .env ] && die "This server is set up already. Its settings are in $PWD/.env. Change them there, then run: ./impact360.sh start"
  local domain=${DOMAIN:-} certificate=${CERTIFICATE:-} choice site url files more=
  [ -n "$domain" ] || read -rp "Address of the site, for example impact360.example.org: " domain
  domain=${domain#https://}; domain=${domain%/}; domain=${domain,,}
  [[ $domain =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || die "\"$domain\" is not an address. Write it without a path, for example impact360.example.org."
  if [ -z "$certificate" ]; then
    say "" "Where does the certificate for HTTPS come from?"
    say "  1  It is made and renewed automatically. The address must lead to this server, and ports 80 and 443 must be open to the internet."
    say "  2  I have the files certificate.pem and key.pem."
    say "  3  Another web server in front of this one takes care of HTTPS."
    say "  4  It is only a trial. Browsers will show a warning."
    read -rp "1, 2, 3 or 4: " choice
    case $choice in 1) certificate=automatic ;; 2) certificate=files ;; 3) certificate=proxy ;; 4) certificate=trial ;; *) die "Choose 1, 2, 3 or 4." ;; esac
  fi
  site="https://$domain"; url="https://$domain"; files=compose.yml:compose.https.yml
  case $certificate in
    automatic | files | trial) ;;
    proxy) site="http://"; files=compose.yml:compose.proxy.yml ;;
    *) die "CERTIFICATE must be automatic, files, proxy or trial." ;;
  esac
  # For a trial beside another web server, or a base image of your own.
  [ -z "${HTTPS_PORT:-}" ] || { url="$url:$HTTPS_PORT"; more="HTTPS_PORT=$HTTPS_PORT"$'\n'; }
  [ -z "${HTTP_PORT:-}" ] || more+="HTTP_PORT=$HTTP_PORT"$'\n'
  [ -z "${NODE_IMAGE:-}" ] || more+="NODE_IMAGE=$NODE_IMAGE"$'\n'

  umask 077
  mkdir -p backups certificates
  # Under another name until everything is there, so that an interrupted setup can be repeated.
  cat > .env.unfinished <<TEXT
# Settings of this server. Keep this file secret: whoever has it can read every record.
COMPOSE_FILE=${COMPOSE_FILE:-$files}
DOMAIN=$domain
SITE=$site
APP_URL=$url
PUBLIC_HOST=${url#https://}
CERTIFICATE=$certificate
${more}RUN_AS=$(id -u):$(id -g)

# Email. Leave SMTP_HOST empty to send none: links are then passed on by hand.
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=

# Backups: where they go, when they are made (Malaysian time) and how many days they stay.
BACKUP_FOLDER=./backups
BACKUP_AT=02:30
BACKUP_KEEP_DAYS=30

# Secrets.
TEXT
  say "Building the application. The first time takes several minutes."
  compose --env-file .env.unfinished --profile tools build
  docker run --rm --network none impact360-tools server-secrets.mjs >> .env.unfinished
  mv .env.unfinished .env
  say "" "Backups are encrypted with this passphrase. Write it down now and keep it somewhere else than on this server:" "" "    $(value BACKUP_PASSPHRASE)" ""
  say "If the server is lost, nobody can open a backup without it."
  [ "$certificate" != files ] || say "Put certificate.pem and key.pem into $PWD/certificates."
  say "Next: ./impact360.sh start"
}

start() {
  need_setup
  if [ "$(value CERTIFICATE)" = files ]; then
    for file in certificate.pem key.pem; do [ -f "certificates/$file" ] || die "$PWD/certificates/$file is missing."; done
  fi
  docker image inspect impact360-app impact360-tools >/dev/null 2>&1 || compose --profile tools build
  up db auth
  tool server-migrate.mjs
  up --remove-orphans
  say "" "MJ Impact360 is running. Its address is $(value APP_URL)"
}

update() {
  need_setup
  # A base image of your own is not fetched from the internet.
  if [ -n "$(value NODE_IMAGE)" ]; then compose --profile tools build; else compose --profile tools build --pull; fi
  local database; database=$(compose ps --all --quiet db)
  up db
  # In a new database container, the sign-in service has to connect again.
  [ -z "$database" ] || [ "$database" = "$(compose ps --all --quiet db)" ] || compose restart auth
  tool backup.mjs backup
  up auth
  # Visitors see a short notice from here on, and nobody can write while the tables change.
  compose stop app
  if ! tool server-migrate.mjs; then
    up --no-recreate --no-deps app
    die "The update stopped at the step above, which was undone. The earlier version is running again. Keep the message for whoever maintains the application."
  fi
  up --remove-orphans
  docker image prune --force --filter label=org.impact360.image >/dev/null
  say "" "Updated. MJ Impact360 is running at $(value APP_URL)"
}

restore() {
  need_setup
  local file=${1:-} result=0
  [ -n "$file" ] || die "Use: ./impact360.sh restore <file>"
  [[ $file = /* ]] || file="$started_in/$file"
  [ -f "$file" ] || die "There is no file $file."
  quietly up --detach --wait db auth
  # Nobody can save anything that would be lost a moment later.
  quietly stop app backup
  quietly run --rm --volume "$file:/restore/$(basename "$file"):ro" tools backup.mjs restore "/restore/$(basename "$file")" "${@:2}" || result=$?
  quietly up --detach --wait
  return $result
}

status() {
  need_setup
  local folder newest works=0
  compose ps --all --format 'table {{.Service}}\t{{.Status}}'
  say ""
  if compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" 2>/dev/null; then
    say "The application works. Its address is $(value APP_URL)"
  else
    works=1
    say "The application does not work. Look at: ./impact360.sh logs"
  fi
  folder=$(value BACKUP_FOLDER)
  newest=$(find "$folder" -maxdepth 1 -name 'mj-impact360-*' ! -name '*.unfinished' -printf '%f\n' 2>/dev/null | sort | tail -1)
  say "Newest backup: ${newest:-none}"
  say "Free space: $(df -h --output=avail "$(docker info --format '{{.DockerRootDir}}' 2>/dev/null)" 2>/dev/null | tail -1 | tr -d ' ') for the database, $(df -h --output=avail "$folder" | tail -1 | tr -d ' ') for backups"
  return $works
}

new_keys() {
  need_setup
  say "This replaces the keys for sessions. Everyone has to sign in again. Use it when somebody may have seen the file .env."
  confirm keys "$@"
  umask 077
  { grep -vE '^(JWT_SECRET|JWT_PRIVATE_KEYS|JWT_PUBLIC_KEYS|PUBLISHABLE_KEY|SECRET_KEY)=' .env; docker run --rm --network none impact360-tools server-secrets.mjs keys; } > .env.unfinished
  mv .env.unfinished .env
  compose exec -T db psql -U supabase_admin -d postgres -qc 'delete from auth.sessions'
  up
  say "" "The keys are new."
}

delete() {
  need_setup
  say "This deletes every organisation, participant, report and account on this server. Backups and the file .env stay in $PWD."
  confirm delete "$@"
  compose --profile tools down --volumes --remove-orphans
  say "Deleted. If you do not need the backups any more, delete them too, and the copies elsewhere."
}

command=${1:-}
[ $# -eq 0 ] || shift
case $command in
  setup) setup ;;
  start) start ;;
  stop) need_setup; compose stop ;;
  restart) need_setup; up --force-recreate --no-deps app web ;;
  status) status ;;
  logs) need_setup; compose logs --tail 200 "$@" ;;
  admin) need_setup; tool platform-admin.mjs "$@" ;;
  password) need_setup; tool set-password.mjs "$@" ;;
  two-step-off) need_setup; tool two-step-off.mjs "$@" ;;
  mail-test) need_setup; tool mail-test.mjs "$@" ;;
  backup) need_setup; tool backup.mjs backup ;;
  restore) restore "$@" ;;
  update) update ;;
  demo) need_setup; tool reset-demo.mjs "$@" ;;
  new-keys) new_keys "$@" ;;
  delete) delete "$@" ;;
  "" | help | -h | --help) usage ;;
  *) usage >&2; exit 1 ;;
esac
