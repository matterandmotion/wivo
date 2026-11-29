#!/usr/bin/env bash
# Stand-ins: a phone clip (a slow zoom over a still, 1080p50 HEVC 10-bit with stereo sound, 8 s)
# and a product photo (smooth colour with fine detail, as a PNG).
set -eu
mkdir -p media
tmp=$(mktemp -d)
still="$tmp/still.png"
ffmpeg -v error -y -f lavfi -i "mandelbrot=s=3200x2000:start_x=-0.743643887037151:start_y=0.13182590420533:start_scale=0.005:end_scale=0.005:outer=normalized_iteration_count" -frames:v 1 "$still"
ffmpeg -v error -y -loop 1 -framerate 50 -i "$still" -f lavfi -i "sine=frequency=220:sample_rate=48000" -t 8 \
  -vf "zoompan=z='1+0.0008*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=50,format=yuv420p10le" \
  -ac 2 -c:v libx265 -preset fast -crf 24 -x265-params log-level=error -tag:v hvc1 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac media/ocean.mov
rm -rf "$tmp"
ffmpeg -v error -y -f lavfi -i "mandelbrot=s=2400x1600:start_x=-0.7453:start_y=0.1127:start_scale=0.0006:end_scale=0.0006:outer=normalized_iteration_count,format=rgb24" -frames:v 1 media/product-shot.png
