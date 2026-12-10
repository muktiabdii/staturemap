#!/usr/bin/env bash
# =============================================================================
# StatureMap — Production Deployment Script
#
# Runs on the VPS from /srv/apps/staturemap/production/ (or anywhere with
# docker-compose.prod.yml + .env alongside).
#
# Sequence:
#   1. Validate IMAGE_TAG (must be a 7-40 hex commit SHA) and required env
#   2. Pull app, worker, migrator images at the same tag
#   3. Ensure db + redis are up and healthy
#   4. pg_dump backup (compressed, timestamped, permission-restricted)
#   5. Run migrator one-shot (profile: migrate)
#   6. Deploy app + worker at the new SHA
#   7. Verify app health endpoint
#
# On failure at any step before (6): the running app/worker are untouched.
# On health failure after (6): instructions for rollback are printed;
# no automatic database restore is performed.
#
# Safety:
#   - Operates only on the staturemap Compose project (-p staturemap-prod)
#   - No global docker cleanup commands (no system/volume prune)
#   - No credentials are echoed; compose reads .env itself
#   - Requires docker + docker compose access for the invoking user
# =============================================================================

set -euo pipefail

# --- Minimal safe PATH --------------------------------------------------------
# Prevents PATH-hijacking attacks when invoked via the wrapper as root.
# This also ensures docker and system tools are found at known locations.
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

# --- Configuration ------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="${SCRIPT_DIR}/docker-compose.prod.yml"
ENV_FILE="${SCRIPT_DIR}/.env"
BACKUP_DIR="${SCRIPT_DIR}/backups"
PROJECT_NAME="staturemap-prod"
HEALTH_URL="http://127.0.0.1:3100/api/v1/health"
HEALTH_RETRIES=10
HEALTH_INTERVAL=6

# Compose invocation shared by every step.
compose() {
  docker compose -p "${PROJECT_NAME}" --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" "$@"
}

log()  { printf '[deploy] %s\n' "$*"; }
fail() { printf '[deploy] FATAL: %s\n' "$*" >&2; exit 1; }

# --- 1. Preflight: environment and image tag ---------------------------------
[[ -f "${ENV_FILE}" ]]    || fail ".env not found at ${ENV_FILE}"
[[ -f "${COMPOSE_FILE}" ]] || fail "docker-compose.prod.yml not found at ${COMPOSE_FILE}"
command -v docker >/dev/null || fail "docker not available in PATH"

# Preserve caller-supplied IMAGE_TAG (from wrapper) before sourcing .env,
# which may define its own IMAGE_TAG for direct/rollback invocations.
_WRAPPER_TAG="${IMAGE_TAG:-}"

# shellcheck source=/dev/null
set -a; source "${ENV_FILE}"; set +a

# If the wrapper supplied a SHA, it takes absolute precedence over .env.
# This prevents .env from silently overriding a CI-supplied SHA.
[[ -n "${_WRAPPER_TAG}" ]] && IMAGE_TAG="${_WRAPPER_TAG}"

: "${IMAGE_REPO:?IMAGE_REPO must be set in .env}"
: "${IMAGE_TAG:?IMAGE_TAG must be set in .env or passed by the wrapper}"
: "${POSTGRES_USER:?POSTGRES_USER must be set in .env}"
: "${POSTGRES_DB:?POSTGRES_DB must be set in .env}"

# IMAGE_TAG must look like a git commit SHA (7..40 hex chars). "latest",
# empty, or arbitrary strings are rejected by design.
if [[ ! "${IMAGE_TAG}" =~ ^[0-9a-f]{7,40}$ ]]; then
  fail "IMAGE_TAG '${IMAGE_TAG}' is not a valid commit SHA. Deployment aborted. Set IMAGE_TAG to the full or short commit SHA of the image to deploy."
fi

log "Deploying ${IMAGE_REPO}-{app,worker,migrator}:${IMAGE_TAG}"

# --- 2. Pull images at identical tag ------------------------------------------
log "Pulling images..."
compose pull app worker migrator || fail "Image pull failed. Check IMAGE_REPO/IMAGE_TAG and GHCR login (docker login ghcr.io)."

# --- 3. Ensure db + redis healthy ---------------------------------------------
log "Starting db + redis (if not already running)..."
compose up -d db redis
for svc in db redis; do
  log "Waiting for ${svc} to become healthy..."
  ok=0
  for _ in $(seq 1 12); do
    if compose ps --format '{{.Service}} {{.Health}}' | awk -v s="${svc}" '$1==s && $2=="healthy"{found=1} END{exit !found}'; then
      ok=1; break
    fi
    sleep 5
  done
  [[ "${ok}" = "1" ]] || fail "${svc} did not become healthy. Deployment aborted; running app/worker untouched."
done
log "db and redis are healthy."

# --- 4. Backup PostgreSQL ------------------------------------------------------
mkdir -p "${BACKUP_DIR}"
BACKUP_FILE="${BACKUP_DIR}/pre-deploy-${IMAGE_TAG}-$(date +%Y%m%d-%H%M%S).sql.gz"

log "Creating database backup: ${BACKUP_FILE}"
# pg_dump runs inside the db container; the password comes from the
# container's own environment (POSTGRES_PASSWORD was set at init), so no
# credential ever appears in this script's output or process list.
compose exec -T db pg_dump -U "${POSTGRES_USER}" "${POSTGRES_DB}" | gzip > "${BACKUP_FILE}"

# Verify the backup: must exist, be non-empty, and be valid gzip.
[[ -s "${BACKUP_FILE}" ]] || fail "Backup file is empty or missing. Deployment aborted; running app/worker untouched."
gzip -t "${BACKUP_FILE}" 2>/dev/null || fail "Backup failed gzip integrity check. Deployment aborted; running app/worker untouched."
chmod 600 "${BACKUP_FILE}"
log "Backup OK ($(du -h "${BACKUP_FILE}" | cut -f1)) — old backups are never removed automatically."

# --- 5. Migration (one-shot migrator) ------------------------------------------
log "Running prisma migrate deploy (one-shot migrator)..."
if ! compose --profile migrate run --rm migrator; then
  fail "Migration FAILED. Deployment aborted; running app/worker untouched. Database was backed up at: ${BACKUP_FILE}"
fi
log "Migration applied successfully."

# --- 6. Deploy app + worker -----------------------------------------------------
log "Deploying app + worker at ${IMAGE_TAG}..."
compose up -d app worker

# --- 7. Health verification -----------------------------------------------------
log "Verifying app health endpoint..."
ok=0
for _ in $(seq 1 "${HEALTH_RETRIES}"); do
  if curl -fsS -m 5 "${HEALTH_URL}" >/dev/null 2>&1; then ok=1; break; fi
  sleep "${HEALTH_INTERVAL}"
done

if [[ "${ok}" != "1" ]]; then
  cat >&2 <<EOF
[deploy] FATAL: app health check FAILED after deployment.
[deploy] The new containers are running but the app is not answering.
[deploy]
[deploy] ROLLBACK INSTRUCTIONS (manual — database is NOT touched):
[deploy]   1. Edit ${ENV_FILE} and set IMAGE_TAG to the previous working SHA
[deploy]   2. Run: docker compose -p ${PROJECT_NAME} --env-file ${ENV_FILE} -f ${COMPOSE_FILE} up -d app worker
[deploy]   3. Confirm health: curl ${HEALTH_URL}
[deploy]   4. Investigate: docker compose -p ${PROJECT_NAME} logs app worker
[deploy]
[deploy] DO NOT restore the database automatically. The pre-deploy backup is at:
[deploy]   ${BACKUP_FILE}
[deploy] Restore is an emergency-only manual procedure (see docs/deployment.md).
EOF
  exit 1
fi

log "Deployment complete: ${IMAGE_TAG} is live and healthy."
