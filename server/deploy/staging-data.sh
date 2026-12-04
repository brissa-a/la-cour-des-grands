#!/usr/bin/env bash
# server/deploy/staging-data.sh --run|--yes [<commit>]: fills the staging's data volume lcdg-staging-data on the Dedibox with a copy of
# production's, once, then runs on it, once per call, the pipeline of <commit> (origin/claude/recursing-stonebraker-8b3425 by default),
# which a branch of origin must hold, so that deploy-staging.sh serves data production's pipeline does not publish yet. Repeatable. Each
# command is shown first; with --run each write waits for "yes", with --yes it runs at once (see "Confirmations" in server/README.md).
# 1. Checks that a branch of origin, as origin holds it now, has the commit, and that the commit has the pipeline's Dockerfile.
# 2. Checks that the files it takes from this checkout, this script, staging-data-copy.sh, stagingDataReport.ts, confirm.sh and
#    docker-compose.staging.yml, are those of its HEAD, which a branch of origin must hold too.
# 3. Checks that the box has production's data volume lcdg-data.
# 4. Builds the image lcdg-staging-pipeline:<commit> on the box from the commit's files, with this checkout's docker-compose.staging.yml.
# 5. Unless lcdg-staging-data holds a data root already: checks the disk has room for a copy of lcdg-data and the pipeline's downloads,
#    creates lcdg-staging-data if missing, owned by the pipeline's user, and copies lcdg-data into it, read-only, with its photos as the
#    staging pipeline's cutouts (staging-data-copy.sh).
# 6. Runs the pipeline once in a container of lcdg-staging removed once done: no scheduler, no ntfy token nor Anthropic key, no new
#    cutout, its own downloads (lcdg-staging_pipeline-cache) and output (lcdg-staging_pipeline-output), at a low CPU weight. When it
#    finds the lock of lcdg-staging-data held while no staging pipeline runs, a run killed before it could release it left it: removes
#    it and runs the pipeline again.
# 7. Says where the data stands: the version published, constituencies/map.geojson and its count, the last run.
# It never writes lcdg-data, never touches the project lcdg nor its volumes, and removes no volume nor image: lcdg-staging-data, the pipeline's
# volumes and images stay on the box.
set -euo pipefail

usage() {
  printf 'usage: server/deploy/staging-data.sh --run|--yes [<commit, origin/claude/recursing-stonebraker-8b3425 by default>]\n' >&2
  exit 2
}
case ${1:-} in
  --run) ;;
  --yes) export CONFIRM_YES=1 ;;
  *) usage ;;
esac
shift
if (($# > 1)); then usage; fi
wanted=${1:-origin/claude/recursing-stonebraker-8b3425}
if [[ $wanted == -* ]]; then usage; fi

readonly CONTEXT=abysshopper
readonly PROJECT=lcdg-staging
readonly IMAGE=lcdg-staging-pipeline
readonly PRODUCTION_DATA=lcdg-data
readonly STAGING_DATA=lcdg-staging-data
readonly PIPELINE_USER=10002:10002
# pipeline/src/publication/runs.ts: another run holds the data root's v2/.lock.
readonly EXIT_LOCKED=4
readonly COMPOSE_FILE=server/deploy/docker-compose.staging.yml
# The pipeline's downloads, some 3 GB in production, and a margin.
readonly DOWNLOADS_KB=$((4 * 1024 * 1024))

# A shell that rolled production back holds them (server/README.md): nothing here may pass them on.
unset NTFY_TOKEN ANTHROPIC_API_KEY

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
readonly here root

# shellcheck source=SCRIPTDIR/confirm.sh
source "$here/confirm.sh"
confirm_init "server/deploy/staging-data.sh is repeatable: run it again."

step "The commit, on origin"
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
if [[ -n $captured ]]; then die "no branch of origin holds $commit: push it first, staging runs only what origin holds"; fi
capture read "List the pipeline's Dockerfile and entry point in $commit" git -C "$root" ls-tree --name-only "$commit" -- pipeline/deploy/Dockerfile pipeline/src/main.ts
if [[ $captured != *pipeline/deploy/Dockerfile* || $captured != *pipeline/src/main.ts* ]]; then die "$commit has no pipeline/deploy/Dockerfile or pipeline/src/main.ts: it has no pipeline staging can run"; fi
readonly commit tag=${commit:0:12}

step "This checkout's staging files"
checkout_files=(server/deploy/staging-data.sh server/deploy/staging-data-copy.sh server/deploy/stagingDataReport.ts server/deploy/confirm.sh "$COMPOSE_FILE")
capture read "List the changes no commit holds, staged, unstaged or untracked, in the files this script takes from this checkout" \
  git -C "$root" status --porcelain -- "${checkout_files[@]}" ||
  die "could not read the state of this checkout"
if [[ -n $captured ]]; then die "this checkout changed files this script takes from it, and no commit holds the change: commit and push it, or restore them"$'\n'"$captured"; fi
capture read "List a commit of this checkout's HEAD that no branch of origin holds" git -C "$root" rev-list --max-count=1 HEAD --not "${heads[@]}" ||
  die "could not compare this checkout's HEAD with the branches of origin: run the script again"
if [[ -n $captured ]]; then die "no branch of origin holds this checkout's HEAD, whose scripts and staging compose file run: push it first"; fi

step "The box"
invoke read "Check that production's data volume exists on $CONTEXT" docker --context "$CONTEXT" volume inspect --format '{{.Name}}' "$PRODUCTION_DATA" >/dev/null ||
  die "no volume $PRODUCTION_DATA on $CONTEXT: there is no production data to copy"

step "Build"
commit_tree=$(mktemp -d)
readonly commit_tree
trap 'rm -rf "$commit_tree"' EXIT
extract="git -C $(shell_words "$root") archive $commit | tar -x -C $(shell_words "$commit_tree")"
ask read "Extract the files of $commit into a temporary folder" "$extract"
eval "$extract" 3>&-
invoke read "Put this checkout's $COMPOSE_FILE in place of the commit's" cp "$here/docker-compose.staging.yml" "$commit_tree/$COMPOSE_FILE"
compose=(env LCDG_TAG="$tag" docker --context "$CONTEXT" compose --project-name "$PROJECT" --file "$commit_tree/$COMPOSE_FILE" --profile data)
invoke write "Build the image $IMAGE:$tag on $CONTEXT from the files of $commit" "${compose[@]}" build lcdg-staging-pipeline
reader=(docker --context "$CONTEXT" run --rm --network none --read-only)

step "The staging's data volume"
capture read "List the volumes named $STAGING_DATA on $CONTEXT" docker --context "$CONTEXT" volume ls --quiet --filter "name=$STAGING_DATA"
volume=absent
if grep -qxF "$STAGING_DATA" <<<"$captured"; then volume=present; fi
copied=no
if [[ $volume == present ]]; then
  capture read "List the data root of $STAGING_DATA, read-only" "${reader[@]}" --volume "$STAGING_DATA:/data:ro" "$IMAGE:$tag" ls -A /data
  if grep -qxF v2 <<<"$captured"; then copied=yes; fi
fi
if [[ $copied == yes ]]; then
  printf '%s holds a data root already: not copied again\n' "$STAGING_DATA"
else
  capture read "Measure $PRODUCTION_DATA and the room left on its disk, read-only" \
    "${reader[@]}" --volume "$PRODUCTION_DATA:/from:ro" "$IMAGE:$tag" sh -c 'du -sk /from && df -Pk /from'
  read -r data_kb _ <<<"$captured"
  read -r _ _ _ free_kb _ <<<"${captured##*$'\n'}"
  if [[ ! $data_kb =~ ^[0-9]+$ || ! $free_kb =~ ^[0-9]+$ ]]; then die "could not read the size of $PRODUCTION_DATA or the room left:"$'\n'"$captured"; fi
  needed_kb=$((data_kb + DOWNLOADS_KB))
  printf '%s: %s kB; free on its disk: %s kB; needed: %s kB with the pipeline'"'"'s downloads\n' "$PRODUCTION_DATA" "$data_kb" "$free_kb" "$needed_kb"
  if ((free_kb < needed_kb)); then die "$CONTEXT has $free_kb kB free, $needed_kb needed: nothing was copied"; fi
  if [[ $volume == absent ]]; then
    invoke write "Create the empty volume $STAGING_DATA on $CONTEXT, labelled as the project $PROJECT's" \
      docker --context "$CONTEXT" volume create --label "com.docker.compose.project=$PROJECT" "$STAGING_DATA"
    invoke write "Give the root of $STAGING_DATA to the pipeline's user, as production's deploy does for lcdg-data" \
      docker --context "$CONTEXT" run --rm --network none --user 0:0 --cap-drop ALL --cap-add CHOWN --volume "$STAGING_DATA:/data" "$IMAGE:$tag" chown "$PIPELINE_USER" /data
  fi
  copy="$(shell_words "${compose[@]}" run --rm --no-TTY lcdg-staging-data-copy) < $(shell_words "$here/staging-data-copy.sh")"
  ask write "Copy $PRODUCTION_DATA, mounted read-only, into $STAGING_DATA, and its current photos into the staging pipeline's output (creates the volume ${PROJECT}_pipeline-output)" "$copy"
  eval "$copy" 3>&-
fi

step "The pipeline"
run_pipeline() {
  pipeline_status=0
  invoke write "Run the pipeline of $commit once on $STAGING_DATA: no ntfy, no Claude, no new cutout (creates ${PROJECT}_pipeline-cache and the network ${PROJECT}_pipeline)" \
    "${compose[@]}" run --rm --no-TTY lcdg-staging-pipeline || pipeline_status=$?
}
run_pipeline
if ((pipeline_status == EXIT_LOCKED)); then
  capture read "List the staging pipeline's containers running on $CONTEXT" \
    docker --context "$CONTEXT" ps --quiet --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=lcdg-staging-pipeline"
  if [[ -n $captured ]]; then die "another run of the staging's pipeline holds $STAGING_DATA/v2/.lock, in the container $captured: run staging-data.sh again once it has ended"; fi
  capture read "Read who holds the lock of $STAGING_DATA, read-only" "${reader[@]}" --volume "$STAGING_DATA:/data:ro" "$IMAGE:$tag" cat /data/v2/.lock || true
  printf 'No staging pipeline runs, yet %s/v2/.lock is held by %s: a run killed before it could release it left it.\n' "$STAGING_DATA" "${captured:-nobody now}"
  invoke write "Remove the lock that killed run left in $STAGING_DATA, then run the pipeline again" \
    docker --context "$CONTEXT" run --rm --network none --read-only --cap-drop ALL --user "$PIPELINE_USER" --volume "$STAGING_DATA:/data" "$IMAGE:$tag" rm /data/v2/.lock
  run_pipeline
fi

step "Summary"
report="$(shell_words "${reader[@]}" --interactive --volume "$STAGING_DATA:/data:ro" "$IMAGE:$tag" node --input-type=module-typescript -) < $(shell_words "$here/stagingDataReport.ts")"
ask read "Read where the data of $STAGING_DATA stands, read-only" "$report"
eval "$report" 3>&- || true
printf '%s, %s_pipeline-cache, %s_pipeline-output and the images %s stay on %s; deploy-staging.sh serves %s.\n' \
  "$STAGING_DATA" "$PROJECT" "$PROJECT" "$IMAGE" "$CONTEXT" "$STAGING_DATA"
if ((pipeline_status != 0)); then die "the pipeline exited with $pipeline_status: its own output above says why, the last run above is older if it was killed"; fi
