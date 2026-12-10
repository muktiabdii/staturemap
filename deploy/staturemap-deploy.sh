#!/bin/bash
# =============================================================================
# /usr/local/sbin/staturemap-deploy  —  Root-only deployment entry point
#
# This wrapper is the ONLY command the `deploy` user is permitted to run via
# sudo.  It accepts exactly one argument: a full 40-character lowercase hex
# commit SHA.  It then invokes deploy.sh as root, with IMAGE_TAG forced to
# that SHA, working from the fixed production directory.
#
# SECURITY NOTES:
#   - Shebang uses absolute /bin/bash — not "env bash" — to avoid PATH abuse.
#   - PATH is set to a minimal trusted value at the top of this script.
#   - BASH_ENV, ENV, CDPATH are cleared to prevent startup-file injection.
#   - All executables are referenced by absolute path.
#   - deploy.sh ownership (root, not group/world writable) is verified before exec.
#   - A non-blocking flock prevents concurrent deployments.
#
# INSTALL (manual, as root on VPS):
#   See deploy/README-wrapper.md for full instructions.
#
# Usage (by deploy user via sudo):
#   sudo /usr/local/sbin/staturemap-deploy <full-40-char-sha>
# =============================================================================

set -euo pipefail

# ---------------------------------------------------------------------------
# 1. Sanitize environment — first action before anything else runs.
#    Clears vectors for startup-file injection and PATH hijacking.
# ---------------------------------------------------------------------------
unset BASH_ENV ENV CDPATH
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

# ---------------------------------------------------------------------------
# 2. Constants — all hardcoded, cannot be overridden by the caller.
# ---------------------------------------------------------------------------
readonly PRODUCTION_DIR="/srv/apps/staturemap/production"
readonly DEPLOY_SCRIPT="${PRODUCTION_DIR}/deploy.sh"
readonly LOCK_FILE="/run/staturemap-deploy.lock"

# Absolute paths for every executable used in this script.
readonly _BASH="/bin/bash"
readonly _FLOCK="/usr/bin/flock"
readonly _STAT="/usr/bin/stat"
readonly _PRINTF="/usr/bin/printf"

# ---------------------------------------------------------------------------
# 3. Argument validation — accept nothing except one exact 40-char hex SHA.
# ---------------------------------------------------------------------------
if [[ $# -ne 1 ]]; then
  "${_PRINTF}" 'Usage: staturemap-deploy <40-char-hex-sha>\n' >&2
  "${_PRINTF}" 'Error: expected exactly 1 argument, got %d.\n' "$#" >&2
  exit 1
fi

SHA="${1}"

# Full 40-character SHA only. Rejects: short SHAs, "latest", empty strings,
# paths, shell metacharacters, whitespace, uppercase — anything that is not
# exactly 40 lowercase hex digits.
if [[ ! "${SHA}" =~ ^[0-9a-f]{40}$ ]]; then
  "${_PRINTF}" 'Error: "%s" is not a valid full 40-character hex commit SHA.\n' "${SHA}" >&2
  "${_PRINTF}" 'Provide the full SHA from the CI build (e.g. github.sha output).\n' >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# 4. Mutual exclusion — prevent concurrent deployments.
#    Non-blocking: fails immediately if another instance holds the lock.
# ---------------------------------------------------------------------------
exec 9>"${LOCK_FILE}"
if ! "${_FLOCK}" -n 9; then
  "${_PRINTF}" 'Error: another deployment is already in progress (lock: %s).\n' "${LOCK_FILE}" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# 5. deploy.sh integrity checks before handing control.
#    Must be: owned by root, not group-writable, not world-writable.
# ---------------------------------------------------------------------------
if [[ ! -f "${DEPLOY_SCRIPT}" ]]; then
  "${_PRINTF}" 'Error: deploy.sh not found at %s\n' "${DEPLOY_SCRIPT}" >&2
  exit 1
fi

OWNER="$("${_STAT}" -c '%U' "${DEPLOY_SCRIPT}")"
if [[ "${OWNER}" != "root" ]]; then
  "${_PRINTF}" 'Error: %s is not owned by root (owner: %s). Aborting.\n' \
    "${DEPLOY_SCRIPT}" "${OWNER}" >&2
  exit 1
fi

# Check octal permissions: reject if group-writable (bit 4 of middle digit)
# or world-writable (bit 2 of last digit).  stat -c '%a' gives e.g. "755".
PERMS="$("${_STAT}" -c '%a' "${DEPLOY_SCRIPT}")"
GROUP_DIGIT="${PERMS: -2:1}"   # middle (group) permission digit
WORLD_DIGIT="${PERMS: -1:1}"   # last (world) permission digit
if (( GROUP_DIGIT & 2 )); then
  "${_PRINTF}" 'Error: %s is group-writable (perms: %s). Aborting.\n' \
    "${DEPLOY_SCRIPT}" "${PERMS}" >&2
  exit 1
fi
if (( WORLD_DIGIT & 2 )); then
  "${_PRINTF}" 'Error: %s is world-writable (perms: %s). Aborting.\n' \
    "${DEPLOY_SCRIPT}" "${PERMS}" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# 6. Execute deploy.sh with IMAGE_TAG forced to the validated SHA.
#    The .env in PRODUCTION_DIR is read by deploy.sh itself; this wrapper
#    does NOT read, print, or forward any credential.
#    IMAGE_TAG is exported here; deploy.sh saves it before sourcing .env
#    and restores it after, so .env cannot override the CI-supplied SHA.
# ---------------------------------------------------------------------------
"${_PRINTF}" '[wrapper] Starting deployment for SHA: %s\n' "${SHA}"

export IMAGE_TAG="${SHA}"
cd "${PRODUCTION_DIR}"
exec "${_BASH}" "${DEPLOY_SCRIPT}"
