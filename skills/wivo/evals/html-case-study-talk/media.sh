#!/usr/bin/env bash
# A stand-in for a recorded talk: a slow zoom over a still, 720p30 H.264 with sound, 20 s.
set -eu
mkdir -p media
tmp=$(mktemp -d)
still="$tmp/still.png"
ffmpeg -v error -y -f lavfi -i "mandelbrot=s=1920x1080:start_x=-0.16:start_y=1.0405:start_scale=0.004:end_scale=0.004:outer=normalized_iteration_count" -frames:v 1 "$still"
ffmpeg -v error -y -loop 1 -framerate 30 -i "$still" -f lavfi -i "sine=frequency=330:sample_rate=44100" -t 20 \
  -vf "zoompan=z='1+0.0005*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=30,format=yuv420p" \
  -ac 2 -c:v libx264 -preset medium -crf 20 -c:a aac -b:a 192k media/client-talk.mp4
rm -rf "$tmp"
