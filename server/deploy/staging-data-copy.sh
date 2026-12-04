#!/bin/sh
# staging-data.sh sends this to lcdg-staging-data-copy on stdin, as the pipeline's user: copies production's data root, read-only at
# <from>, into the staging's, <data>, once, hard links and modes kept, then gives each photo of the current version to the staging's
# pipeline as its cutout, so that it publishes production's photos without cutting any out. A copy cut short leaves only <data>/.partial,
# which the next one replaces: <data>/v2 appears complete or not at all.
#   sh -s [<from> [<data> [<photos>]]] < staging-data-copy.sh
set -eu
from=${1:-/from}
data=${2:-/data}
photos=${3:-/app/pipeline/output/photos}

if [ -e "$data/v2" ]; then
  echo "$data/v2 is there already: nothing copied"
  exit 0
fi
rm -rf "$data/.partial"
mkdir "$data/.partial"
# sh has no pipefail: a reading tar that fails, on a file it cannot open or one gone meanwhile, leaves this mark instead.
{ tar -C "$from" -cf - v2 || : >"$data/.partial/unread"; } | tar -C "$data/.partial" -xpf -
if [ -e "$data/.partial/unread" ]; then
  rm -rf "$data/.partial"
  echo "could not read the whole of $from/v2: nothing copied, run staging-data.sh again once it can be read" >&2
  exit 1
fi
# Production's pipeline holds it from start to end of a run, whose files are half written meanwhile.
if [ -e "$data/.partial/v2/.lock" ]; then
  rm -rf "$data/.partial"
  echo "production's pipeline was running ($from/v2/.lock): nothing copied, run staging-data.sh again once it has ended" >&2
  exit 1
fi
version=$(sed -n 's/.*"version":"\([0-9a-f]\{40\}\)".*/\1/p' "$data/.partial/v2/current.json")
if [ -z "$version" ]; then
  echo "$from/v2/current.json names no version" >&2
  exit 1
fi
mkdir -p "$photos"
for photo in "$data/.partial/v2/$version/photos/"*.webp; do
  if [ -e "$photo" ] && [ ! -e "$photos/${photo##*/}" ]; then cp "$photo" "$photos/"; fi
done
mv "$data/.partial/v2" "$data/v2"
rmdir "$data/.partial"
echo "copied $from/v2 into $data/v2, current version $version"
