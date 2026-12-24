#!/usr/bin/env bash
# Guard mode: check a block of text once. Reads FL_TEXT, FL_PROVIDER, FL_GUARD_FAIL_ON; the text is data, never shell.
set -uo pipefail

# printf %s, never echo — the text is untrusted and may start with a dash
# or contain escapes that echo would interpret.
printf '%s' "$FL_TEXT" > faultline-guard-input.txt

if [ ! -s faultline-guard-input.txt ] || ! grep -q '[^[:space:]]' faultline-guard-input.txt; then
  echo "faultline: guard received empty text — nothing to check." >&2
  echo "guard-passed=true" >> "$GITHUB_OUTPUT"
  echo "guard-json=" >> "$GITHUB_OUTPUT"
  exit 0
fi

ARGS=()
if [ -n "$FL_PROVIDER" ]; then
  ARGS+=(--provider "$FL_PROVIDER")
fi
if [ -n "$FL_GUARD_FAIL_ON" ]; then
  ARGS+=(--fail-on "$FL_GUARD_FAIL_ON")
fi

# One engine call. The table in the log, the saved report and the gate all come
# from this one answer: a second call would cost the customer a second time and
# could answer differently from the report on file.
set +e
faultline guard ${ARGS[@]+"${ARGS[@]}"} --json < faultline-guard-input.txt > faultline-guard.json
GUARD_EXIT=$?
node "$(dirname "${BASH_SOURCE[0]}")/guard-table.mjs" faultline-guard.json
READABLE=$?
set -e

# A gate without a readable report has checked nothing, so it must not pass.
if [ "$READABLE" -ne 0 ] && [ "$GUARD_EXIT" -eq 0 ] && [ -n "$FL_GUARD_FAIL_ON" ]; then
  echo "::error::faultline guard returned no readable report, so nothing was checked."
  GUARD_EXIT=1
fi

echo "guard-json=faultline-guard.json" >> "$GITHUB_OUTPUT"
if [ "$GUARD_EXIT" -eq 0 ]; then
  echo "guard-passed=true" >> "$GITHUB_OUTPUT"
else
  echo "guard-passed=false" >> "$GITHUB_OUTPUT"
fi

exit $GUARD_EXIT
