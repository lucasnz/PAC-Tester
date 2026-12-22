#!/usr/bin/env bash
# Updates the cdnjs libraries used by the site's HTML and recomputes every SRI hash
# from the real CDN files. Changes are applied to the working tree and staged in git.
#
# By default each library is moved to the latest stable release on cdnjs within the
# same major version as currently pinned (e.g. codemirror 5.x stays on 5.x).
#
# Usage (from the repo root):
#   ./update-cdn-deps.sh                          # auto: latest same-major for every library
#   ./update-cdn-deps.sh public                   # same, explicit HTML folder
#   ./update-cdn-deps.sh public jshint=2.13.6     # pin a specific version (others untouched)
# Requires: git, curl, openssl, jq
set -euo pipefail
DIR=public
if [ $# -gt 0 ] && [ -d "$1" ]; then DIR="$1"; shift; fi
shopt -s nullglob
FILES=("$DIR"/*.html)
[ ${#FILES[@]} -gt 0 ] || { echo "No HTML files in $DIR"; exit 2; }
for c in git curl openssl jq; do command -v $c >/dev/null || { echo "Missing: $c"; exit 2; }; done
git diff --quiet -- "${FILES[@]}" && git diff --cached --quiet -- "${FILES[@]}" \
  || { echo "Uncommitted changes in $DIR/*.html - commit or stash first"; exit 2; }

# 1. Work out targets
TARGETS=("$@")
if [ ${#TARGETS[@]} -eq 0 ]; then
  while read -r lib cur; do
    major=${cur%%.*}
    latest=$(curl -fsSL "https://api.cdnjs.com/libraries/$lib?fields=versions" \
      | jq -r '.versions[]' | grep -E "^${major}\.[0-9]+(\.[0-9]+)*$" | sort -V | tail -1) \
      || { echo "Could not get versions for $lib from cdnjs"; exit 1; }
    [ -n "$latest" ] || { echo "No $major.x versions of $lib on cdnjs"; exit 1; }
    if [ "$latest" = "$cur" ]; then echo "$lib $cur is already the latest $major.x"
    else echo "$lib $cur -> $latest"; TARGETS+=("$lib=$latest"); fi
  done < <(grep -ohE 'cdnjs\.cloudflare\.com/ajax/libs/[^/]+/[^/"]+/' "${FILES[@]}" \
            | sed -E 's#.*/libs/([^/]+)/([^/]+)/#\1 \2#' | sort -u)
fi
[ ${#TARGETS[@]} -gt 0 ] || { echo "Nothing to update"; exit 0; }

TMP=$(mktemp -d)
rollback() { git checkout -q -- "${FILES[@]}"; rm -rf "$TMP"; echo "Rolled back - no files changed"; exit 1; }

# 2. Bump versions in cdnjs URLs
for t in "${TARGETS[@]}"; do
  lib=${t%%=*}; ver=${t#*=}
  [[ "$lib" =~ ^[A-Za-z0-9._-]+$ && "$ver" =~ ^[0-9A-Za-z.+-]+$ ]] || { echo "Bad target: $t"; rollback; }
  sed -i -E "s#(cdnjs\.cloudflare\.com/ajax/libs/$lib/)[^/\"]+/#\1$ver/#g" "${FILES[@]}"
done

# 3. Recompute SRI for every cdnjs tag (each file downloaded once)
grep -ohE '(src|href)="https://cdnjs\.cloudflare\.com/[^"]+"[^>]*integrity="[^"]+"' "${FILES[@]}" | sort -u |
while read -r tag; do
  url=$(sed -E 's/.*(src|href)="([^"]+)".*/\2/' <<<"$tag")
  old=$(sed -E 's/.*integrity="([^"]+)".*/\1/' <<<"$tag")
  alg=${old%%-*}
  curl -fsSL "$url" -o "$TMP/f" || { echo "FAILED to download $url"; exit 1; }
  new="$alg-$(openssl dgst -"$alg" -binary "$TMP/f" | openssl base64 -A)"
  for f in "${FILES[@]}"; do sed -i "\\|$url|s|integrity=\"$old\"|integrity=\"$new\"|" "$f"; done
  [ "$old" = "$new" ] && echo "  unchanged hash  $url" || echo "  updated hash    $url"
done || rollback
rm -rf "$TMP"

# 4. Stage the changes
if git diff --quiet -- "${FILES[@]}"; then echo "No changes"; exit 0; fi
git add -- "${FILES[@]}"
echo; git diff --cached --stat -- "${FILES[@]}"
echo "Changes staged. Review with 'git diff --cached', then commit."
