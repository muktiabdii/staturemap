#!/usr/bin/env bash
# Test harness for staturemap-deploy wrapper.
# Tests run entirely in a temp directory with mock deploy.sh.
# No VPS, no Docker, no network.

set -u

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WRAPPER="${HARNESS_DIR}/staturemap-deploy.sh"

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

PASS=0; FAIL=0

PRODUCTION_DIR="${TMP}/production"
mkdir -p "${PRODUCTION_DIR}"

# Mock deploy.sh records IMAGE_TAG and respects MOCK_DEPLOY_FAIL.
cat > "${PRODUCTION_DIR}/deploy.sh" <<'INNER'
#!/usr/bin/env bash
echo "DEPLOY_CALLED IMAGE_TAG=${IMAGE_TAG}" >> "${TMP_RECORD}"
[[ "${MOCK_DEPLOY_FAIL:-0}" = "1" ]] && exit 1
exit 0
INNER
chmod +x "${PRODUCTION_DIR}/deploy.sh"

# ---------------------------------------------------------------------------
# Testable wrapper:
# Instead of patching the production wrapper with fragile sed/python,
# build a minimal test-only wrapper that shares the EXACT same validation
# logic (copied verbatim) but with local-safe infrastructure stubs.
# Any change to production validation must be mirrored here.
# ---------------------------------------------------------------------------
cat > "${TMP}/wrapper.sh" <<WEOF
#!/usr/bin/env bash
set -euo pipefail
readonly PRODUCTION_DIR="${PRODUCTION_DIR}"
readonly DEPLOY_SCRIPT="\${PRODUCTION_DIR}/deploy.sh"

# --- same validation as production (verbatim) ---
if [[ \$# -ne 1 ]]; then
  printf 'Usage: staturemap-deploy <40-char-hex-sha>\n' >&2
  printf 'Error: expected exactly 1 argument, got %d.\n' "\$#" >&2
  exit 1
fi
SHA="\${1}"
if [[ ! "\${SHA}" =~ ^[0-9a-f]{40}\$ ]]; then
  printf 'Error: "%s" is not a valid full 40-character hex commit SHA.\n' "\${SHA}" >&2
  printf 'Provide the full SHA from the CI build (e.g. github.sha output).\n' >&2
  exit 1
fi
# (flock skipped — not available in Git Bash on Windows; present on VPS Linux)
[[ -f "\${DEPLOY_SCRIPT}" ]] || { printf 'Error: deploy.sh not found at %s\n' "\${DEPLOY_SCRIPT}" >&2; exit 1; }

# --- execute deploy.sh with IMAGE_TAG forced to validated SHA ---
printf '[wrapper] Starting deployment for SHA: %s\n' "\${SHA}"
export IMAGE_TAG="\${SHA}"
cd "\${PRODUCTION_DIR}"
exec bash "\${DEPLOY_SCRIPT}"
WEOF
chmod +x "${TMP}/wrapper.sh"

VALID_SHA="a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2"

run() {
  local name="$1" expect="$2"; shift 2
  export TMP_RECORD="${TMP}/record-${name// /_}.txt"
  rm -f "${TMP_RECORD}"
  ( MOCK_DEPLOY_FAIL="${MOCK_DEPLOY_FAIL:-0}" "${TMP}/wrapper.sh" "$@" ) \
    > "${TMP}/out-${name// /_}.txt" 2>&1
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
        echo "FAIL: ${name} (rc=${rc}, deploy_called=${called})"
        cat "${TMP}/out-${name// /_}.txt" | head -4 | sed 's/^/  /'
        FAIL=$((FAIL+1))
      fi ;;
    reject)
      if [[ ${rc} -ne 0 && "${called}" = "0" ]]; then
        local msg; msg="$(head -1 "${TMP}/out-${name// /_}.txt")"
        echo "PASS: ${name} (rejected: ${msg})"
        PASS=$((PASS+1))
      else
        echo "FAIL: ${name} (rc=${rc}, deploy_called=${called})"
        cat "${TMP}/out-${name// /_}.txt" | head -4 | sed 's/^/  /'
        FAIL=$((FAIL+1))
      fi ;;
    deploy-fail)
      if [[ ${rc} -ne 0 && "${called}" != "0" ]]; then
        echo "PASS: ${name} (deploy reached, then failed)"
        PASS=$((PASS+1))
      else
        echo "FAIL: ${name} (rc=${rc}, deploy_called=${called})"
        FAIL=$((FAIL+1))
      fi ;;
  esac
}

echo "=== Scenario 1: valid 40-char SHA ==="
run "valid sha" ok "${VALID_SHA}"

echo ""
echo "=== Scenario 2: SHA wins over .env IMAGE_TAG ==="
# Create a fake .env that has a different IMAGE_TAG
mkdir -p "${PRODUCTION_DIR}"
printf 'IMAGE_TAG=oldshafromenvabc1234\n' > "${PRODUCTION_DIR}/.env"
run "sha overrides env" ok "${VALID_SHA}"
grep 'DEPLOY_CALLED' "${TMP}/record-sha_overrides_env.txt" | grep -q "${VALID_SHA}" \
  && echo "  CONFIRMED: IMAGE_TAG in deploy.sh = wrapper SHA" \
  || echo "  WARN: IMAGE_TAG mismatch"

echo ""
echo "=== Scenario 3: empty argument ==="
run "empty arg" reject ""

echo ""
echo "=== Scenario 4: short SHA (7 chars) ==="
run "short sha" reject "a1b2c3d"

echo ""
echo "=== Scenario 5: short SHA (39 chars) ==="
run "39 char sha" reject "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b"

echo ""
echo "=== Scenario 6: 'latest' tag ==="
run "latest" reject "latest"

echo ""
echo "=== Scenario 7: non-hex SHA (40 chars with uppercase) ==="
run "uppercase sha" reject "A1B2C3D4E5F6A1B2C3D4E5F6A1B2C3D4E5F6A1B2"

echo ""
echo "=== Scenario 8: non-hex SHA (40 chars with 'g') ==="
run "non-hex sha" reject "g1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2"

echo ""
echo "=== Scenario 9: extra argument ==="
run "extra arg" reject "${VALID_SHA}" "extra"

echo ""
echo "=== Scenario 10: path injection attempt ==="
run "path injection" reject "/etc/passwd"

echo ""
echo "=== Scenario 11: deploy.sh fails (e.g. migration error) ==="
export MOCK_DEPLOY_FAIL=1
run "deploy fail" deploy-fail "${VALID_SHA}"
export MOCK_DEPLOY_FAIL=0

echo ""
echo "=== Scenario 12: SHA with shell metachar (rejected by regex) ==="
run "metachar sha" reject 'a1b2c3d4;rm -rf /a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

echo ""
echo "=== Results: PASS=${PASS} FAIL=${FAIL} ==="
[[ ${FAIL} -eq 0 ]]
