#!/usr/bin/env bash
# Test harness for deploy.sh — runs entirely with mocked docker/curl.
# No VPS, no real images, no real database. Every failure scenario is
# simulated by overriding the mock's behavior via env vars.

set -u

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY="${HARNESS_DIR}/deploy.sh"
TMP_ROOT="$(mktemp -d)"
MOCK_BIN="${TMP_ROOT}/mock-bin"
TMP_ENV="${TMP_ROOT}/env"
mkdir -p "${MOCK_BIN}" "${TMP_ENV}"
trap 'rm -rf "${TMP_ROOT}"' EXIT

# --- Mock layout ---------------------------------------------------------------
# ${MOCK_BIN}/docker  — logs calls, behavior via MOCK_* env vars
# ${MOCK_BIN}/curl   — health result via MOCK_HEALTH
# ${MOCK_BIN}/gzip   — passthrough (real gzip) unless MOCK_BACKUP_EMPTY=1
mkdir -p "${MOCK_BIN}"

cat > "${MOCK_BIN}/docker" <<'MOCK'
#!/usr/bin/env bash
# Mock docker compose. Fails steps according to MOCK_* variables.
echo "docker $*" >> "${MOCK_LOG:-/dev/null}"
case "$*" in
  *"compose"*)
    case "$*" in
      *" pull "*)
        [[ "${MOCK_PULL_FAIL:-0}" = "1" ]] && exit 1
        exit 0 ;;
      *"up -d db redis"*)
        exit 0 ;;
      *" ps "*|*" ps")
        if [[ "${MOCK_DB_UNHEALTHY:-0}" = "1" ]]; then
          echo "db starting"
          echo "redis healthy"
        else
          echo "db healthy"
          echo "redis healthy"
        fi
        exit 0 ;;
      *"exec -T db pg_dump"*)
        if [[ "${MOCK_BACKUP_EMPTY:-0}" = "1" ]]; then
          exit 0
        fi
        echo "-- mock dump of staturemap"
        exit 0 ;;
      *"profile migrate run --rm migrator"*)
        [[ "${MOCK_MIGRATE_FAIL:-0}" = "1" ]] && exit 1
        exit 0 ;;
      *"up -d app worker"*)
        echo "MOCK: app-worker-deployed" >> "${MOCK_LOG:-/dev/null}"
        exit 0 ;;
      *)
        exit 0 ;;
    esac
    ;;
  *)
    exit 0 ;;
esac
MOCK
chmod +x "${MOCK_BIN}/docker"

# No-op sleep so retry loops complete instantly in tests
cat > "${MOCK_BIN}/sleep" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "${MOCK_BIN}/sleep"

cat > "${MOCK_BIN}/curl" <<'MOCK'
#!/usr/bin/env bash
echo "curl $*" >> "${MOCK_LOG:-/dev/null}"
if [[ "${MOCK_HEALTH_FAIL:-0}" = "1" ]]; then
  exit 7
fi
echo '{"status":"ok"}'
MOCK
chmod +x "${MOCK_BIN}/curl"

# gzip passthrough that can simulate an empty/invalid backup
cat > "${MOCK_BIN}/gzip" <<'MOCK'
#!/usr/bin/env bash
if [[ "${MOCK_BACKUP_EMPTY:-0}" = "1" ]]; then
  # produce an empty file, then make it non-gzip so -t fails
  : > /dev/null
  cat /dev/null
  exit 0
fi
exec /usr/bin/gzip "$@"
MOCK
chmod +x "${MOCK_BIN}/gzip"

# sed for backup-dir timestamps — passthrough
cat > "${MOCK_BIN}/du" <<'MOCK'
#!/usr/bin/env bash
echo "1.2M"
MOCK
chmod +x "${MOCK_BIN}/du"

# --- Test runner ---------------------------------------------------------------
PASS=0; FAIL=0

make_env() {
  local tag="$1"
  cat > "${TMP_ENV}/.env" <<EOF
IMAGE_REPO=ghcr.io/mockuser/staturemap
IMAGE_TAG=${tag}
POSTGRES_USER=mockuser
POSTGRES_PASSWORD=mockpass
POSTGRES_DB=mockdb
DATABASE_URL=postgresql://mockuser:mockpass@db:5432/mockdb
REDIS_URL=redis://redis:6379
JWT_SECRET=mock-secret-32-characters-long!!
EOF
}

run_case() {
  local name="$1" expect="$2" env_tag="$3"; shift 3
  local log="${TMP_ENV}/case-$(echo "${name}" | tr ' ' '_').log"
  rm -f "${log}" "${log}.out"
  export MOCK_LOG="${log}"
  make_env "${env_tag}"
  # deploy.sh expects to live next to compose+env: set up a sandbox dir
  local sandbox="${TMP_ENV}/sb"
  rm -rf "${sandbox}"; mkdir -p "${sandbox}"
  cp "${DEPLOY}" "${sandbox}/deploy.sh"
  cp "${TMP_ENV}/.env" "${sandbox}/.env"
  cp "${HARNESS_DIR}/../docker-compose.prod.yml" "${sandbox}/"
  mkdir -p "${sandbox}/backups"
  ( cd "${sandbox}" && PATH="${MOCK_BIN}:${PATH}" ./deploy.sh ) > "${log}.out" 2>&1
  local rc=$?
  local deployed
  deployed="$(grep -c "app-worker-deployed" "${log}" 2>/dev/null)"
  deployed="${deployed:-0}"
  if [[ "${expect}" = "abort" ]]; then
    if [[ ${rc} -ne 0 && "${deployed}" = "0" ]]; then
      echo "PASS: ${name} (aborted, nothing deployed)"; PASS=$((PASS+1))
    else
      echo "FAIL: ${name} (rc=${rc}, deployed=${deployed})"; FAIL=$((FAIL+1))
    fi
  elif [[ "${expect}" = "abort-after-deploy" ]]; then
    # Deploy happened, then health failed: rc!=0, containers up, rollback text present
    local rb
    rb="$(grep -c "ROLLBACK INSTRUCTIONS" "${log}.out" 2>/dev/null || true)"
    if [[ ${rc} -ne 0 && "${deployed}" != "0" && "${rb}" != "0" ]]; then
      echo "PASS: ${name} (deployed then failed, rollback instructions shown)"; PASS=$((PASS+1))
    else
      echo "FAIL: ${name} (rc=${rc}, deployed=${deployed}, rollback_text=${rb})"; FAIL=$((FAIL+1))
    fi
  else
    if [[ ${rc} -eq 0 && "${deployed}" != "0" ]]; then
      echo "PASS: ${name} (deployed)"; PASS=$((PASS+1))
    else
      echo "FAIL: ${name} (rc=${rc}, deployed=${deployed})"; FAIL=$((FAIL+1))
    fi
  fi
}

echo "=== Scenario 1: happy path ==="
export MOCK_PULL_FAIL=0 MOCK_MIGRATE_FAIL=0 MOCK_HEALTH_FAIL=0
run_case "happy path" "ok" "abc1234"

echo ""
echo "=== Scenario 2: IMAGE_TAG invalid (empty) ==="
run_case "empty tag" "abort" ""

echo ""
echo "=== Scenario 3: IMAGE_TAG = latest (must be rejected) ==="
run_case "latest tag" "abort" "latest"

echo ""
echo "=== Scenario 4: IMAGE_TAG garbage (non-hex) ==="
run_case "garbage tag" "abort" "zzznotasha"

echo ""
echo "=== Scenario 5: pull failure ==="
export MOCK_PULL_FAIL=1
run_case "pull fail" "abort" "abc1234"
export MOCK_PULL_FAIL=0

echo ""
echo "=== Scenario 6: db never healthy ==="
export MOCK_DB_UNHEALTHY=1
run_case "db unhealthy" "abort" "abc1234"
export MOCK_DB_UNHEALTHY=0

echo ""
echo "=== Scenario 7: backup empty ==="
export MOCK_BACKUP_EMPTY=1
run_case "empty backup" "abort" "abc1234"
export MOCK_BACKUP_EMPTY=0

echo ""
echo "=== Scenario 8: migration failure ==="
export MOCK_MIGRATE_FAIL=1
run_case "migrate fail" "abort" "abc1234"
export MOCK_MIGRATE_FAIL=0

echo ""
echo "=== Scenario 9: health check failure after deploy ==="
export MOCK_HEALTH_FAIL=1
run_case "health fail" "abort-after-deploy" "abc1234"
export MOCK_HEALTH_FAIL=0

echo ""
echo "=== Results: PASS=${PASS} FAIL=${FAIL} ==="
[[ ${FAIL} -eq 0 ]]
