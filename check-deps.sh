#!/usr/bin/env bash
# Checks the third-party code used by the static site:
#   1. cdnjs libraries: pinned version vs latest (same major and overall)
#   2. Known vulnerabilities in the pinned versions (npm audit)
#   3. SRI integrity hashes still match the CDN files
#   4. js/ascii_pac_utils.js vs Mozilla's upstream copy
#   5. Other external scripts/styles (unversioned)
# Usage: ./check-deps.sh [public-dir]      Requires: npm, curl, openssl, jq
# Exit code 1 if vulnerabilities or SRI mismatches are found.
set -uo pipefail
DIR="${1:-public}"
UPSTREAM_PAC="https://raw.githubusercontent.com/mozilla-firefox/firefox/main/netwerk/base/ascii_pac_utils.js"
shopt -s nullglob
HTML=("$DIR"/*.html)
[ ${#HTML[@]} -gt 0 ] || { echo "No HTML files in $DIR"; exit 2; }
for c in npm curl openssl jq; do command -v $c >/dev/null || { echo "Missing: $c"; exit 2; }; done
FAIL=0

echo "== 1. Library versions (cdnjs name = npm name) =="
mapfile -t LIBS < <(grep -ohE 'cdnjs\.cloudflare\.com/ajax/libs/[^/]+/[^/"]+/' "${HTML[@]}" \
  | sed -E 's#.*/libs/([^/]+)/([^/]+)/#\1 \2#' | sort -u)
printf '%-12s %-9s %-18s %-9s\n' LIBRARY PINNED LATEST-SAME-MAJOR LATEST
for entry in "${LIBS[@]}"; do
  read -r lib ver <<<"$entry"
  same=$(npm view "$lib@^${ver%%.*}" version --json 2>/dev/null | jq -r 'if type=="array" then .[-1] else . end')
  latest=$(npm view "$lib" version 2>/dev/null)
  flag=""; [ "$same" != "$ver" ] && flag="  <- update available"
  printf '%-12s %-9s %-18s %-9s%s\n' "$lib" "$ver" "${same:-?}" "${latest:-?}" "$flag"
done

echo; echo "== 2. Known vulnerabilities (npm audit) =="
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
deps=$(for e in "${LIBS[@]}"; do read -r l v <<<"$e"; printf '"%s":"%s",' "$l" "$v"; done)
echo "{\"name\":\"dep-check\",\"version\":\"1.0.0\",\"private\":true,\"dependencies\":{${deps%,}}}" > "$TMP/package.json"
if (cd "$TMP" && npm install --package-lock-only --ignore-scripts --silent >/dev/null 2>&1); then
  (cd "$TMP" && npm audit --omit=dev) || FAIL=1
else
  echo "Could not resolve packages for audit"; FAIL=1
fi

echo; echo "== 3. SRI hashes =="
grep -ohE '(src|href)="https://[^"]+"[^>]*integrity="[^"]+"' "${HTML[@]}" | sort -u | while read -r tag; do
  url=$(sed -E 's/.*(src|href)="([^"]+)".*/\2/' <<<"$tag")
  want=$(sed -E 's/.*integrity="([^"]+)".*/\1/' <<<"$tag")
  alg=${want%%-*}
  if ! curl -fsSL "$url" -o "$TMP/sri_file" 2>/dev/null; then
    echo "UNREACHABLE $url"; echo 1 > "$TMP/sri_fail"; continue
  fi
  got="$alg-$(openssl dgst -"$alg" -binary "$TMP/sri_file" | openssl base64 -A)"
  if [ "$got" = "$want" ]; then echo "OK          $url"; else echo "MISMATCH    $url"; echo 1 > "$TMP/sri_fail"; fi
done
[ -f "$TMP/sri_fail" ] && FAIL=1

echo; echo "== 4. ascii_pac_utils.js vs Mozilla upstream (ignoring whitespace/blank lines) =="
if [ -f "$DIR/js/ascii_pac_utils.js" ] && curl -fsSL "$UPSTREAM_PAC" -o "$TMP/upstream.js"; then
  if diff -wB "$TMP/upstream.js" "$DIR/js/ascii_pac_utils.js" >/dev/null; then echo "Identical to upstream"
  else echo "Differs from upstream ($(diff -wB "$TMP/upstream.js" "$DIR/js/ascii_pac_utils.js" | grep -c '^[<>]') changed lines). Review with:"
       echo "  diff -wB <(curl -s $UPSTREAM_PAC) $DIR/js/ascii_pac_utils.js"; fi
else echo "Skipped (local file missing or upstream unreachable)"; fi

echo; echo "== 5. Other external resources (no version pin) =="
grep -ohE '(src|href)="https://[^"]+"' "${HTML[@]}" | grep -v cdnjs | grep -vE '\.html?"|github\.com/[^/]+/[^/]+"|wikipedia|mozilla\.org|chromium' \
  | sed -E 's/^(src|href)="//; s/"$//' | sort -u | sed 's/^/  /'

echo; [ $FAIL -eq 0 ] && echo "RESULT: OK" || echo "RESULT: issues found"
exit $FAIL
