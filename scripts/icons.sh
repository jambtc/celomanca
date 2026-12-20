#!/usr/bin/env bash
# PNG icons for the PWA from the SVG logo (needs rsvg-convert). Run after changing the logo: npm run icons
set -euo pipefail
cd "$(dirname "$0")/.."
out=public/img/icons
mkdir -p "$out"
for size in 32 192 512; do
  rsvg-convert -w "$size" -h "$size" public/img/logo.svg -o "$out/icon-$size.png"
done
rsvg-convert -w 180 -h 180 public/img/maskable.svg -o "$out/apple-touch-icon.png"
rsvg-convert -w 512 -h 512 public/img/maskable.svg -o "$out/maskable-512.png"
echo "icons: $(ls "$out" | wc -l) files in $out"
