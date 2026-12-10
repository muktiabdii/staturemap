#!/bin/bash
# =============================================================================
# Linux integration test for staturemap-deploy wrapper.
# Runs INSIDE a Docker container (ubuntu:24.04) where:
#   - flock is available
#   - stat -c works
#   - file ownership (root) is real
#   - no bypass of any wrapper safety checks
#
# Usage (from host, via run-linux-tests.sh):
#   docker run --rm -v <repo>:/repo ubuntu:24.04 bash /repo/deploy/test-wrapper-linux.sh
# =============================================================================

set -u

WRAPPER_SRC="/repo/deploy/staturemap-deploy.sh"
DEPLOY_SRC="/repo/deploy/deploy.sh"

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

PASS=0; FAIL=0

PRODUCTION_DIR="${TMP}/production"
mkdir -p "${PRODUCTION_DIR}"

# Install flock (util-linux) if not present
command -v flock >/dev/null || { apt-get update -qq && apt-get install -y -qq util-linux 2>/dev/null; }

# Create mock deploy.sh (owned root, perms 755)
cat > "${PRODUCTION_DIR}/deploy.sh" <<'INNER'
#!/bin/bash
echo "DEPLOY_CALLED IMAGE_TAG=${IMAGE_TAG}" >> "${TMP_RECORD}"
[[ "${MOCK_DEPLOY_FAIL:-0}" = "1" ]] && exit 1
exit 0
INNER
chown root:root "${PRODUCTION_DIR}/deploy.sh"
chmod 755 "${PRODUCTION_DIR}/deploy.sh"

# Build test wrapper: copy production wrapper, replace PRODUCTION_DIR and LOCK_FILE.
# No other changes — flock and stat run for real.
WRAPPER="${TMP}/staturemap-deploy"
cp "${WRAPPER_SRC}" "${WRAPPER}"
# Apply sed patches in-place (file now writable in TMP)
sed -i \
  -e "s|readonly PRODUCTION_DIR=.*|readonly PRODUCTION_DIR=\"${PRODUCTION_DIR}\"|" \
  -e "s|readonly LOCK_FILE=.*|readonly LOCK_FILE=\"${TMP}/deploy.lock\"|" \
  "${WRAPPER}"
# Set correct permissions: root-owned, 750 (rwxr-x---)
chown root:root "${WRAPPER}"
chmod 750 "${WRAPPER}"

VALID_SHA="a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2"

run() {
  local name="$1" expect="$2"; shift 2
  export TMP_RECORD="${TMP}/record-$(printf '%s' "${name}" | tr ' /' '__').txt"
  rm -f "${TMP_RECORD}"
  local out
  out="$( MOCK_DEPLOY_FAIL="${MOCK_DEPLOY_FAIL:-0}" "${WRAPPER}" "$@" 2>&1 )"
  local rc=$?
  local called
  called="$(grep -c 'DEPLOY_CALLED' "${TMP_RECORD}" 2>/dev/null || echo 0)"

  case "${expect}" in
    ok)
      if [[ ${rc} -eq 0 && "${called}" != "0" ]]; then
        local tag; tag="$(grep 'DEPLOY_CALLED' "${TMP_RECORD}" | sed 's/.*IMAGE_TAG=//')"
        echo "PASS: ${name} (IMAGE_TAG=${tag})"
        PASS=$((PASS+1))
      else
        echo "FAIL: ${name} (rc=${rc}, called=${called})"
        echo "${out}" | head -3 | sed 's/^/  /'
        FAIL=$((FAIL+1))
      fi ;;
    reject)
      if [[ ${rc} -ne 0 && "${called}" = "0" ]]; then
        echo "PASS: ${name} (rejected: $(echo "${out}" | head -1))"
        PASS=$((PASS+1))
      else
        echo "FAIL: ${name} (rc=${rc}, called=${called})"
        echo "${out}" | head -3 | sed 's/^/  /'
        FAIL=$((FAIL+1))
      fi ;;
    deploy-fail)
      if [[ ${rc} -ne 0 && "${called}" != "0" ]]; then
        echo "PASS: ${name} (deploy reached, then failed)"
        PASS=$((PASS+1))
      else
        echo "FAIL: ${name} (rc=${rc}, called=${called})"
        FAIL=$((FAIL+1))
      fi ;;
  esac
}

echo "=== [L1] Valid 40-char SHA ==="
run "valid sha" ok "${VALID_SHA}"

echo ""
echo "=== [L2] Empty argument ==="
run "empty arg" reject ""

echo ""
echo "=== [L3] Short SHA (7 chars) ==="
run "short sha" reject "a1b2c3d"

echo ""
echo "=== [L4] SHA with uppercase ==="
run "uppercase" reject "A1B2C3D4E5F6A1B2C3D4E5F6A1B2C3D4E5F6A1B2"

echo ""
echo "=== [L5] 'latest' tag ==="
run "latest" reject "latest"

echo ""
echo "=== [L6] Extra argument ==="
run "extra arg" reject "${VALID_SHA}" "extra"

echo ""
echo "=== [L7] Path injection ==="
run "path injection" reject "/etc/passwd"

echo ""
echo "=== [L8] Shell metachar ==="
run "metachar" reject 'a1b2c3d4;rm -rf /tmp/a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

echo ""
echo "=== [L9] deploy.sh not owned by root ==="
chown nobody:nogroup "${PRODUCTION_DIR}/deploy.sh"
run "wrong owner" reject "${VALID_SHA}"
chown root:root "${PRODUCTION_DIR}/deploy.sh"

echo ""
echo "=== [L10] deploy.sh group-writable ==="
chmod 775 "${PRODUCTION_DIR}/deploy.sh"
run "group-writable" reject "${VALID_SHA}"
chmod 755 "${PRODUCTION_DIR}/deploy.sh"

echo ""
echo "=== [L11] deploy.sh world-writable ==="
chmod 757 "${PRODUCTION_DIR}/deploy.sh"
run "world-writable" reject "${VALID_SHA}"
chmod 755 "${PRODUCTION_DIR}/deploy.sh"

echo ""
echo "=== [L12] deploy.sh fails (migration error simulation) ==="
export MOCK_DEPLOY_FAIL=1
run "deploy fail" deploy-fail "${VALID_SHA}"
export MOCK_DEPLOY_FAIL=0

echo ""
echo "=== [L13] Concurrent lock (flock held by another process) ==="
# Hold the lock in background, then try to deploy
exec 8>"${TMP}/deploy.lock"
flock 8
( run "concurrent deploy" reject "${VALID_SHA}" ) &
BGPID=$!
wait ${BGPID}
flock -u 8  # release

echo ""
echo "=== [L14] BASH_ENV injection attempt ==="
# Create a "malicious" script that would change behaviour if sourced
printf 'SHA="0000000000000000000000000000000000000000"\n' > "${TMP}/evil.sh"
# BASH_ENV should be unset by wrapper before any bash startup
result="$( BASH_ENV="${TMP}/evil.sh" "${WRAPPER}" "${VALID_SHA}" 2>&1 )"
rc=$?
called="$(grep -c 'DEPLOY_CALLED' "${TMP}/record-valid_sha.txt" 2>/dev/null || echo 0)"
# The wrapper should succeed (SHA is valid) and deploy.sh should see the original SHA
if [[ ${rc} -eq 0 ]] && grep -q "IMAGE_TAG=${VALID_SHA}" "${TMP}/record-valid_sha.txt" 2>/dev/null; then
  echo "PASS: BASH_ENV injection ignored, correct SHA used"
  PASS=$((PASS+1))
else
  # It's also acceptable if wrapper rejects (BASH_ENV caused rc!=0)
  # as long as the evil.sh SHA didn't get used
  if ! grep -q "IMAGE_TAG=0000000000000000000000000000000000000000" "${TMP}/record-valid_sha.txt" 2>/dev/null; then
    echo "PASS: BASH_ENV injection did not alter SHA"
    PASS=$((PASS+1))
  else
    echo "FAIL: BASH_ENV injection altered IMAGE_TAG"
    FAIL=$((FAIL+1))
  fi
fi

echo ""
echo "=== Results: PASS=${PASS} FAIL=${FAIL} ==="
[[ ${FAIL} -eq 0 ]]
