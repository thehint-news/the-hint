#!/bin/bash
#
# Vercel "Ignored Build Step" for The Hint (configured in vercel.json).
#   exit 0 = SKIP this build      exit 1 = BUILD
#
# The editor console commits to Git for every action (login, draft save,
# publish, lead swap), and each commit used to trigger a full production
# build. Most of those commits change nothing readers can see.
#
# Rules, in order:
#   1. Superseded: a newer commit is already on the branch. It will build
#      and include this commit's changes, so building this one is wasted
#      (e.g. "Swap lead" immediately followed by "Publish article").
#   2. Compare with the LAST SUCCESSFUL deployment (VERCEL_GIT_PREVIOUS_SHA),
#      not just the previous commit. If a publish build failed, the next
#      commit still sees the article change and builds, so nothing is lost.
#   3. Build only if something outside the "editor-only" paths changed.
#
# Safety: whenever anything is unknown or a git command fails, we BUILD.

set -u

log() { echo "[ignore-build] $*"; }
build() { log "BUILD: $*"; exit 1; }
skip() { log "SKIP: $*"; exit 0; }

# Paths that never affect what the built site shows.
# - drafts: editor-only, read live from Git by the publish console
# - used-tokens.json: login replay protection, read live from Git
# - docs/logs/notes: not part of the app
EDITOR_ONLY_REGEX='^(src/content/drafts/|src/lib/auth/used-tokens\.json$|logs/|docs/|README\.md$|publish_page_access_flow\.md$|audit\.json$|\.vscode/)'

SHA="${VERCEL_GIT_COMMIT_SHA:-}"
PREV="${VERCEL_GIT_PREVIOUS_SHA:-}"
REF="${VERCEL_GIT_COMMIT_REF:-}"

[ -n "$SHA" ] || build "commit SHA unknown"

# --- Rule 1: superseded by a newer commit on the same branch -------------
if [ -n "$REF" ]; then
  LATEST="${IGNORE_BUILD_LATEST_SHA_OVERRIDE:-$(git ls-remote origin "refs/heads/$REF" 2>/dev/null | cut -f1)}"
  if [ -n "$LATEST" ] && [ "$LATEST" != "$SHA" ]; then
    git cat-file -e "$LATEST^{commit}" 2>/dev/null || git fetch -q --depth=50 origin "$LATEST" 2>/dev/null
    if git merge-base --is-ancestor "$SHA" "$LATEST" 2>/dev/null; then
      skip "newer commit ${LATEST:0:7} on '$REF' will build and include this one"
    fi
  fi
fi

# --- Rule 2: compare with the last successful deployment ------------------
[ -n "$PREV" ] || build "no previous successful deployment known"

if ! git cat-file -e "$PREV^{commit}" 2>/dev/null; then
  git fetch -q --depth=200 origin "$PREV" 2>/dev/null || true
fi
git cat-file -e "$PREV^{commit}" 2>/dev/null || build "last deployed commit ${PREV:0:7} not available to compare"

if ! CHANGED="$(git diff --name-only "$PREV" "$SHA" 2>/dev/null)"; then
  build "could not compare with last deployed commit ${PREV:0:7}"
fi

# --- Rule 3: only editor-only files changed? ------------------------------
if [ -z "$CHANGED" ]; then
  skip "no file changes since last successful deployment ${PREV:0:7}"
fi

SITE_CHANGES="$(echo "$CHANGED" | grep -Ev "$EDITOR_ONLY_REGEX" || true)"
if [ -z "$SITE_CHANGES" ]; then
  skip "only editor-only files changed since ${PREV:0:7} (drafts/login tokens/docs)"
fi

build "site files changed since ${PREV:0:7}: $(echo "$SITE_CHANGES" | head -5 | tr '\n' ' ')"
