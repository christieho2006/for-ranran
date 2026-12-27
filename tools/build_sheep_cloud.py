#!/usr/bin/env python3
"""Build the site's cloud-ram point cloud from the supplied reference sheet.

The reference side view is separated from the red backdrop with OpenCV
GrabCut.  We then use an eroded/distance field to give the silhouette real
depth: wool is thickest at its middle and thin at every scalloped edge, so the
body reads as a cloud volume instead of a flat sticker.  Point density follows
local brightness and depth lightly, which keeps the soft fleece highlights
denser than the inked details.

Run from the repository root (needs opencv-python + numpy + Pillow):
    python3 tools/build_sheep_cloud.py

The generated data replaces src/lib/sheep-cloud.js.  Colours are stored as
sRGB bytes (decoded to linear in JS).  Positions are int16 at 4096 px/unit.
"""
from __future__ import annotations

import base64
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / "docs" / "reference-sheep.jpg"
OUTPUT = ROOT / "src" / "lib" / "sheep-cloud.js"
SHEEP_COUNT = 40090

# 40,090 points = exactly the site tree's current point count.
# Local design units: the sheep is 5.7 units wide and 6.45 units tall, matching
# the site's 7.8-unit-tall tree so the camera framing does not change.
TARGET_WIDTH = 5.7
TARGET_Y_CENTER = 0.175
DEPTH = 0.95
POSITION_QUANT = 4096
SEED = 20261228


def build_mask(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """GrabCut the main side-view sheep (top-left of the sheet) from the red."""
    x0, y0, x1, y1 = 30, 10, 820, 850
    crop = rgb[y0:y1, x0:x1].copy()
    h, w = crop.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(
        cv2.cvtColor(crop, cv2.COLOR_RGB2BGR),
        mask,
        (15, 10, w - 35, h - 25),
        bgd,
        fgd,
        7,
        cv2.GC_INIT_WITH_RECT,
    )
    foreground = np.where((mask == 1) | (mask == 3), 255, 0).astype(np.uint8)
    foreground = cv2.morphologyEx(foreground, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(foreground)
    if count > 1:
        largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        foreground = np.where(labels == largest, 255, 0).astype(np.uint8)
    return crop, foreground


def group_map(mask: np.ndarray, rgb: np.ndarray) -> np.ndarray:
    """Assign the nine semantic groups by shape, colour and location."""
    h, w = mask.shape
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    sat = hsv[..., 1].astype(np.float32)
    val = hsv[..., 2].astype(np.float32)
    luma = (
        0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    ).astype(np.float32) / 255.0
    yy, xx = np.indices(mask.shape)

    # Saturated connected area on the upper right = the big ram horn.
    high = (mask & (sat > 75) & (val > 90)).astype(np.uint8) * 255
    high = cv2.morphologyEx(high, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(high)
    horn = np.zeros_like(mask)
    if count > 1:
        biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        horn = labels == biggest

    # The chosen side view looks up-left; that white face/neck is the head.
    head = mask & ~horn & (xx < 0.48 * w) & (yy < 0.56 * h)
    eye = head & (luma < 0.30)
    petals = mask & ~horn & ~head & (sat > 85) & (val > 100)
    tail = mask & ~horn & (xx > 0.86 * w) & (yy > 0.35 * h) & (yy < 0.65 * h)
    legs = mask & ~horn & ~head & (yy > 0.79 * h)

    group = np.zeros_like(mask, dtype=np.uint8)  # BODY = 0
    group[petals] = 6
    group[tail] = 8
    group[head] = 1
    group[eye] = 3
    group[legs] = 2
    group[horn] = 7
    return group


def main() -> None:
    rgb_full = np.asarray(Image.open(REFERENCE).convert("RGB"))
    crop, mask8 = build_mask(rgb_full)
    mask = mask8 > 128
    ys, xs = np.where(mask)
    bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    m = mask[by0:by1, bx0:bx1]
    im = crop[by0:by1, bx0:bx1]
    h, w = m.shape
    rng = np.random.default_rng(SEED)

    dist = cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5)
    dist_norm = dist / dist.max()
    group = group_map(m, im)

    hsv = cv2.cvtColor(im, cv2.COLOR_RGB2HSV)
    luma = (
        0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]
    ).astype(np.float32) / 255.0

    # Soft density: bright fleece clusters get slightly more points than the
    # thin outlines, and thick interior parts are denser than the rim.
    weights = (0.72 + 0.28 * luma) * (0.78 + 0.22 * dist_norm)
    weights[group == 3] *= 2.4  # keep the small amber eye readable
    valid = np.flatnonzero(m.ravel())
    probabilities = weights.ravel()[valid]
    probabilities = probabilities / probabilities.sum()

    # draw_pair must not be a replacement: one point per chosen wool pixel.
    chosen = rng.choice(valid, size=SHEEP_COUNT, replace=False, p=probabilities)
    py, px = np.unravel_index(chosen, (h, w))

    # 2D silhouette from the side view ...
    world_scale = TARGET_WIDTH / w
    x = (px - w / 2) * world_scale
    y = (h / 2 - py) * world_scale + TARGET_Y_CENTER

    # ... then inflation depth from the distance to the silhouette edge.
    # This is the cloud volume: puffed at the torso, thin where wool scallops
    # meet the night, with the points scattered through the full thickness.
    edge_depth = np.power(np.clip(dist_norm[py, px], 0, 1), 0.55)
    z = (rng.random(SHEEP_COUNT) * 2 - 1) * DEPTH * edge_depth
    # small organic puff jitter, enough to break a printed-photo regularity
    x += rng.normal(0, 0.012, SHEEP_COUNT)
    y += rng.normal(0, 0.012, SHEEP_COUNT)

    colors = im[py, px].astype(np.float32) / 255.0
    # Store the original sRGB bytes; JS does the sRGB -> linear conversion.
    srgb = np.clip(np.round(colors * 255), 0, 255).astype(np.uint8)

    positions = np.stack([x, y, z], axis=1).astype(np.float32)
    q = np.round(positions * POSITION_QUANT).astype("<i2")
    groups = group[py, px].astype(np.uint8)

    def b64(arr: np.ndarray) -> str:
        return base64.b64encode(np.ascontiguousarray(arr).tobytes()).decode("ascii")

    position_text = b64(q)
    color_text = b64(srgb)
    group_text = b64(groups)
    # chunk for a readable diff
    chunks = lambda s: ",\n".join(f"  '{s[i:i+140]}'" for i in range(0, len(s), 140))
    counts = {int(g): int((groups == g).sum()) for g in sorted(set(groups.tolist()))}

    module = f'''// Generated by tools/build_sheep_cloud.py from docs/reference-sheep.jpg.
// Do not edit by hand. The cloud is a 40,090-point side-view sheep with depth
// from a silhouette distance field: thick soft wool, scalloped edges, cream
// shading, red/orange curl horn, teal bands, amber eye, petals and pom tail.
export const SHEEP_COUNT = {SHEEP_COUNT};
export const SHEEP_GROUPS = Object.freeze({{
  BODY: 0, HEAD: 1, LEGS: 2, EYE_L: 3, EYE_R: 4, BELL: 5, PETALS: 6, HORN: 7, AURA: 8,
}});
// groups: BODY=0, HEAD=1, LEGS=2, EYE=3, PETALS=6, HORN=7, AURA=8
// counts: {counts!r}
// world bounds: x [{x.min():.3f}, {x.max():.3f}], y [{y.min():.3f}, {y.max():.3f}], z [{z.min():.3f}, {z.max():.3f}]

const POSITION_B64 = [
{chunks(position_text)}
].join('');
const COLOR_B64 = [
{chunks(color_text)}
].join('');
const GROUP_B64 = [
{chunks(group_text)}
].join('');

function bytesFromBase64(text) {{
  if (typeof atob === 'function') {{
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }}
  return new Uint8Array(Buffer.from(text, 'base64'));
}}

const positionBytes = bytesFromBase64(POSITION_B64);
const colorBytes = bytesFromBase64(COLOR_B64);
const groupBytes = bytesFromBase64(GROUP_B64);
const quantized = new Int16Array(positionBytes.buffer, positionBytes.byteOffset, SHEEP_COUNT * 3);
const positions = new Float32Array(SHEEP_COUNT * 3);
for (let i = 0; i < positions.length; i += 1) positions[i] = quantized[i] / {POSITION_QUANT};

const srgbToLinear = (value) => (value <= 0.04045
  ? value / 12.92
  : Math.pow((value + 0.055) / 1.055, 2.4));
const linearLut = Float32Array.from({{ length: 256 }}, (_, i) => srgbToLinear(i / 255));
const colors = new Float32Array(SHEEP_COUNT * 3);
for (let i = 0; i < colorBytes.length; i += 1) colors[i] = linearLut[colorBytes[i]];
const groups = Float32Array.from(groupBytes);

export function buildSheepCloud() {{
  return {{
    count: SHEEP_COUNT,
    positions,
    colors,
    groups,
    bounds: {{
      min: [{x.min():.6f}, {y.min():.6f}, {z.min():.6f}],
      max: [{x.max():.6f}, {y.max():.6f}, {z.max():.6f}],
    }},
  }};
}}
'''
    OUTPUT.write_text(module, encoding="utf-8")
    print("wrote", OUTPUT, "groups", counts)
    print("bounds", x.min(), x.max(), y.min(), y.max())
    print("depth", z.min(), z.max(), "mask", int(m.sum()))


if __name__ == "__main__":
    main()
