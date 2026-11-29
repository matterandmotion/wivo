#!/usr/bin/env bash
# Puts the sample project in the current folder, then makes its media with the native ffmpeg
# (no binary files are kept in the repo).
set -eu
here="$(dirname "$0")"
cp -R "$here/files/." .
bash "$here/media.sh"
