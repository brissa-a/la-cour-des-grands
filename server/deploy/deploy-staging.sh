#!/usr/bin/env bash
# server/deploy/deploy-staging.sh --run|--yes [<commit>]: deploys <commit> (HEAD by default), which a branch of origin must hold, to
# https://lcdg.kxv.fr, the compose project lcdg-staging on the Dedibox. Repeatable. Each command is shown first; with --run each write
# waits for "yes", with --yes it runs at once (see "Confirmations" in server/README.md).
# 1. Checks that a branch of origin, as origin holds it now, has the commit, and that the commit has the server/ layout.
# 2. Checks that the files staging takes from this checkout, this script, confirm.sh and docker-compose.staging.yml, are those of its
#    HEAD, which a branch of origin must hold too.
# 3. Checks that the box has the edge network and the staging's data volume lcdg-staging-data, which staging-data.sh fills.
# 4. Builds the front from the commit's files (git archive), with this checkout's docker-compose.staging.yml in place of the commit's,
#    so that a commit older than that file deploys too, then the image lcdg-staging-server:<commit> on the box.
# 5. Checks that the image can serve the version the staging data's current.json names, then (re)starts lcdg-staging.
# 6. Checks https://lcdg.kxv.fr from outside: the data loaded, X-Robots-Tag, the commit's live test.
# It never touches the project lcdg nor lcdg-data. It reads lcdg-staging-data read-only, as staging-data.sh leaves it: a copy of
# production's data, then the run of a branch's pipeline. The only volume it creates is lcdg-staging_cache, the staging's render cache,
# at its first start, and it removes none: that volume and the images of earlier staging deploys stay on the box.
set -euo pipefail

usage() {
  printf 'usage: server/deploy/deploy-staging.sh --run|--yes [<commit, HEAD by default>]\n' >&2
  exit 2
}
case ${1:-} in
  --run) ;;
  --yes) export CONFIRM_YES=1 ;;
  *) usage ;;
esac
shift
if (($# > 1)); then usage; fi
wanted=${1:-HEAD}
if [[ $wanted == -* ]]; then usage; fi

readonly CONTEXT=abysshopper
readonly ORIGIN=https://lcdg.kxv.fr
readonly PROJECT=lcdg-staging
readonly IMAGE=lcdg-staging-server
readonly DATA_VOLUME=lcdg-staging-data
readonly COMPOSE_FILE=server/deploy/docker-compose.staging.yml
readonly CACHE_VOLUME=${PROJECT}_cache

# A shell that rolled production back holds them (server/README.md): nothing here may pass them on.
unset NTFY_TOKEN ANTHROPIC_API_KEY

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
readonly here root

# shellcheck source=SCRIPTDIR/confirm.sh
source "$here/confirm.sh"
confirm_init "server/deploy/deploy-staging.sh is repeatable: run it again."

step "The commit, on origin"
# Origin's own list, not the refs under origin/: a local one, or one of a branch deleted there since, would vouch for any commit.
capture read "List the branches of origin and their heads, as origin holds them now" git -C "$root" ls-remote --heads origin ||
  die "could not list the branches of origin: nothing says which commits it holds"
heads=()
while IFS=$'\t' read -r sha _; do
  if [[ -n $sha ]]; then heads+=("$sha"); fi
done <<<"$captured"
if ((${#heads[@]} == 0)); then die "origin has no branch"; fi
invoke read "Fetch the branches of origin into origin/*" git -C "$root" fetch --quiet origin '+refs/heads/*:refs/remotes/origin/*' ||
  die "could not fetch origin"
capture read "Resolve $wanted to a commit" git -C "$root" rev-parse --verify --quiet "$wanted^{commit}" ||
  die "$wanted names no commit here"
commit=$captured
capture read "List a commit of $commit that no branch of origin holds" git -C "$root" rev-list --max-count=1 "$commit" --not "${heads[@]}" ||
  die "could not compare $commit with the branches of origin: run the script again"
if [[ -n $captured ]]; then die "no branch of origin holds $commit: push it first, staging deploys only what origin holds"; fi
capture read "List the service's Dockerfile and data check in $commit" git -C "$root" ls-tree --name-only "$commit" -- server/deploy/Dockerfile server/src/checkData.ts
if [[ $captured != *server/deploy/Dockerfile* || $captured != *server/src/checkData.ts* ]]; then die "$commit has no server/deploy/Dockerfile or server/src/checkData.ts: it is older than the service staging runs"; fi
readonly commit tag=${commit:0:12}

step "This checkout's staging files"
checkout_files=(server/deploy/deploy-staging.sh server/deploy/confirm.sh "$COMPOSE_FILE")
capture read "List the changes no commit holds, staged, unstaged or untracked, in the files staging takes from this checkout" \
  git -C "$root" status --porcelain -- "${checkout_files[@]}" ||
  die "could not read the state of this checkout"
if [[ -n $captured ]]; then die "this checkout changed files staging takes from it, and no commit holds the change: commit and push it, or restore them"$'\n'"$captured"; fi
capture read "List a commit of this checkout's HEAD that no branch of origin holds" git -C "$root" rev-list --max-count=1 HEAD --not "${heads[@]}" ||
  die "could not compare this checkout's HEAD with the branches of origin: run the script again"
if [[ -n $captured ]]; then die "no branch of origin holds this checkout's HEAD, whose script, confirm.sh and staging compose file deploy: push it first, staging deploys only what origin holds"; fi

step "The box"
invoke read "Check that Traefik's network edge exists on $CONTEXT" docker --context "$CONTEXT" network inspect --format '{{.Name}}' edge >/dev/null ||
  die "no network edge on $CONTEXT: start Traefik first (edge/)"
invoke read "Check that the staging's data volume exists on $CONTEXT" docker --context "$CONTEXT" volume inspect --format '{{.Name}}' "$DATA_VOLUME" >/dev/null ||
  die "no volume $DATA_VOLUME on $CONTEXT: server/deploy/staging-data.sh creates and fills it"

step "Build"
commit_tree=$(mktemp -d)
readonly commit_tree
trap 'rm -rf "$commit_tree"' EXIT
extract="git -C $(shell_words "$root") archive $commit | tar -x -C $(shell_words "$commit_tree")"
ask read "Extract the files of $commit into a temporary folder" "$extract"
eval "$extract" 3>&-
invoke read "Put this checkout's $COMPOSE_FILE in place of the commit's" cp "$here/docker-compose.staging.yml" "$commit_tree/$COMPOSE_FILE"
invoke read "Install the front's dependencies, as $commit locks them" npm --prefix "$commit_tree/web" ci --no-audit --no-fund
invoke read "Build the front of $commit" npm --prefix "$commit_tree/web" run build
compose=(env LCDG_TAG="$tag" docker --context "$CONTEXT" compose --project-name "$PROJECT" --file "$commit_tree/$COMPOSE_FILE")
invoke write "Build the image $IMAGE:$tag on $CONTEXT from the files of $commit" "${compose[@]}" build

step "Start"
allow_older=
if [[ ${LCDG_ALLOW_OLDER_VERSION:-} == 1 ]]; then allow_older=--allow-older-version; fi
invoke read "Check that $IMAGE:$tag would serve the version the current.json of $DATA_VOLUME names, without network, the data read-only" \
  docker --context "$CONTEXT" run --rm --network none --read-only --volume "$DATA_VOLUME:/data:ro" "$IMAGE:$tag" node server/src/checkData.ts ${allow_older:+"$allow_older"} ||
  die "$IMAGE:$tag cannot serve the current version of $DATA_VOLUME: the staging running stays (LCDG_ALLOW_OLDER_VERSION=1 accepts an older kept version)"
invoke write "Start $PROJECT on $CONTEXT with $IMAGE:$tag, removing the containers of services its compose file no longer names" \
  "${compose[@]}" up --detach --no-build --wait --wait-timeout 300 --remove-orphans
invoke read "List the containers of $PROJECT" "${compose[@]}" ps

step "Checks from outside"
failures=0
report() { # report ok|fail WHAT
  if [[ $1 == ok ]]; then
    printf 'ok    %s\n' "$2"
  else
    printf 'FAIL  %s\n' "$2"
    failures=$((failures + 1))
  fi
}
ask read "Read the health of $ORIGIN every 2 s, 2 minutes at most, until its data version has loaded" "curl -fsS $ORIGIN/healthz"
ready=fail
for _ in $(seq 60); do
  if curl -fsS "$ORIGIN/healthz" 2>/dev/null 3>&- | grep -q '"data":"ready"'; then
    ready=ok
    break
  fi
  sleep 2
done
report "$ready" "$ORIGIN/healthz: the data version has loaded"
for path in / /data/v2/current.json; do
  capture read "Read the headers $ORIGIN$path answers" curl -fsS --output /dev/null --dump-header - "$ORIGIN$path" || captured=
  noindex=fail
  if grep -qix 'x-robots-tag: noindex, nofollow' <<<"${captured//$'\r'/}"; then noindex=ok; fi
  report "$noindex" "$ORIGIN$path: X-Robots-Tag: noindex, nofollow"
done
live=fail
if invoke read "Run the live test of $commit against $ORIGIN" env LIVE_ORIGIN="$ORIGIN" npm --prefix "$commit_tree/server" run test:live; then live=ok; fi
report "$live" "the live test of $commit against $ORIGIN"

step "Summary"
printf '%s runs %s (%s:%s) on the staging'"'"'s data, %s, read-only.\n' "$ORIGIN" "$commit" "$IMAGE" "$tag" "$DATA_VOLUME"
printf 'Images of earlier staging deploys stay on %s: docker --context %s image ls %s\n' "$CONTEXT" "$CONTEXT" "$IMAGE"
printf 'The render cache of %s, the volume %s, stays on %s, compose down included: docker --context %s volume rm %s once %s is down\n' \
  "$PROJECT" "$CACHE_VOLUME" "$CONTEXT" "$CONTEXT" "$CACHE_VOLUME" "$PROJECT"
if ((failures > 0)); then die "$failures check(s) failed"; fi
