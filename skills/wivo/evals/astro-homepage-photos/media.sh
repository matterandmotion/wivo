#!/usr/bin/env bash
# Photo-like stand-ins: smooth colour with fine detail (parts of the Mandelbrot set).
set -eu
mkdir -p media/team
photo() {
  ffmpeg -v error -y -f lavfi \
    -i "mandelbrot=s=$2:start_x=$3:start_y=$4:start_scale=$5:end_scale=$5:outer=normalized_iteration_count" \
    -frames:v 1 -q:v 3 "$1"
}
photo media/hero-harbour.jpg 3200x2000 -0.743643887037151 0.13182590420533 0.005
photo media/team/anna-lindqvist.jpg 1500x1500 -0.7453 0.1127 0.0008
photo media/team/ben-okafor.jpg 1500x1500 -0.16 1.0405 0.004
photo media/team/chloe-martin.jpg 1500x1500 -1.25066 0.02012 0.0003
