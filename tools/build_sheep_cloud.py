#!/usr/bin/env python3
"""Build the site's cloud-ram point cloud from the supplied reference sheet.

The reference side view is separated from the red backdrop with OpenCV
GrabCut.  The small front and back views give the z width at every height, so
the same cloud reads as a round sheep from all three reference angles instead
of a flat side-view sticker.  Point density also follows local brightness and
the side silhouette's distance field, which keeps the soft fleece highlights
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
POSITION_QUANT = 4096
BLESSING_ANCHOR_COUNT = 480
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


def other_view_mask(
    rgb: np.ndarray, box: tuple[int, int, int, int]
) -> tuple[np.ndarray, np.ndarray]:
    """GrabCut the front or back mini view, returning its mask and RGB crop."""
    x0, y0, x1, y1 = box
    crop = rgb[y0:y1, x0:x1].copy()
    h, w = crop.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(
        cv2.cvtColor(crop, cv2.COLOR_RGB2BGR),
        mask,
        (12, 15, w - 20, h - 22),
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
    ys, xs = np.where(foreground > 0)
    top, bottom = ys.min(), ys.max() + 1
    left, right = xs.min(), xs.max() + 1
    return foreground[top:bottom, left:right] > 128, crop[top:bottom, left:right].copy()


def rounded_mask(mask: np.ndarray, sigma: float = 1.8) -> np.ndarray:
    """Round square mask corners and tiny stair-steps at half contrast."""
    blurred = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), sigmaX=sigma, sigmaY=sigma)
    return blurred > 0.5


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


def select_blessing_anchors(positions: np.ndarray, groups: np.ndarray) -> np.ndarray:
    """Evenly spread, stable flower anchors on the visible wool body.

    Farthest-point sampling starts at the chest and grows outward; the first N
    anchors therefore give a pleasing inner-to-outer bloom as more people
    light the sky.  Only BODY points on the camera-facing half are used so
    blossoms sit on open fleece rather than eyes, horn or branches.
    """
    candidates = np.flatnonzero((groups == 0) & (positions[:, 2] > 0.15) & (positions[:, 1] < 0.55))
    xy = positions[candidates, :2]
    start = int(np.argmin(np.sum((xy - np.array([0.0, -0.55])) ** 2, axis=1)))
    chosen = [start]
    distance = np.sum((xy - xy[start]) ** 2, axis=1)
    for _ in range(1, BLESSING_ANCHOR_COUNT):
        nxt = int(np.argmax(distance))
        chosen.append(nxt)
        distance = np.minimum(distance, np.sum((xy - xy[nxt]) ** 2, axis=1))
    return positions[candidates[chosen]].astype(np.float32)



def main() -> None:
    rgb_full = np.asarray(Image.open(REFERENCE).convert("RGB"))
    crop, mask8 = build_mask(rgb_full)
    mask = mask8 > 128
    ys, xs = np.where(mask)
    bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    m = mask[by0:by1, bx0:bx1]
    im = crop[by0:by1, bx0:bx1]
    h, w = m.shape
    m_raw = m.copy()
    m = rounded_mask(m, 3.2)
    rng = np.random.default_rng(SEED)

    dist = cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5)
    dist_norm = dist / dist.max()
    # Keep semantic groups from the original mask; smoothing is only for the
    # sampled silhouette (otherwise a wider blur can merge leg/horn regions).
    group = group_map(m_raw, im)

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

    # ... then real depth from the front and back mini views.  For each side
    # sample row, take the overlap of the front silhouette and the mirrored
    # back silhouette, and scatter z across those actual mask pixels.  So a
    # 90-degree turn reveals the real front silhouette, the other side the
    # back, rather than a boxy extrusion.  The same z offset indexes the
    # front/back colour images, letting the shader show each view's real
    # ears, face, horn curl, petals and tail at the matching rotation.
    front_mask, front_rgb = other_view_mask(rgb_full, (50, 850, 395, 1280))
    back_mask, back_rgb = other_view_mask(rgb_full, (790, 850, 1140, 1280))
    front_mask = rounded_mask(front_mask, 3.0)
    back_mask = rounded_mask(back_mask, 3.0)
    fh, fw_px = front_mask.shape
    bh, bw_px = back_mask.shape
    side_px_world = TARGET_WIDTH / w
    front_px_world = side_px_world * h / fh
    back_px_world = side_px_world * h / bh
    cf = (fw_px - 1) / 2.0
    cb = (bw_px - 1) / 2.0
    row_front = np.clip(
        np.rint(py / (m.shape[0] - 1) * (fh - 1)).astype(int), 0, fh - 1
    )
    row_back = np.clip(
        np.rint(py / (m.shape[0] - 1) * (bh - 1)).astype(int), 0, bh - 1
    )
    allowed_by_side_row: list[np.ndarray] = []
    front_weights_by_side_row: list[np.ndarray] = []
    front_luma = (
        0.2126 * front_rgb[..., 0] + 0.7152 * front_rgb[..., 1]
        + 0.0722 * front_rgb[..., 2]
    ).astype(np.float32) / 255.0
    for side_row in range(h):
        fr = int(np.clip(round(side_row / (h - 1) * (fh - 1)), 0, fh - 1))
        br = int(np.clip(round(side_row / (h - 1) * (bh - 1)), 0, bh - 1))
        offsets = np.flatnonzero(front_mask[fr]) - cf
        back_x = np.rint(cb - offsets * front_px_world / back_px_world).astype(int)
        valid = (back_x >= 0) & (back_x < bw_px)
        valid[valid] &= back_mask[br, back_x[valid]]
        if not valid.any():
            raise RuntimeError(f'front/back silhouettes do not overlap at row {side_row}')
        allowed = offsets[valid]
        allowed_by_side_row.append(allowed)
        # The tiny dark eyes and nose are easily lost in 40k additive points.
        # Give contrast details a little more density, as the brief asks:
        # the shape comes from particle density and depth, not painted lines.
        fx = np.rint(cf + allowed).astype(int)
        lum = front_luma[fr, np.clip(fx, 0, fw_px - 1)]
        contrast = np.clip((0.34 - lum) / 0.34, 0, 1) ** 1.4
        weights = 0.85 + 3.4 * contrast
        front_weights_by_side_row.append(weights / weights.sum())
    saved_offsets = np.empty(SHEEP_COUNT, np.float32)
    for side_row in range(h):
        members = np.flatnonzero(py == side_row)
        if members.size:
            allowed = allowed_by_side_row[side_row]
            weights = front_weights_by_side_row[side_row]
            saved_offsets[members] = rng.choice(
                allowed, size=members.size, replace=True, p=weights
            )
    z = saved_offsets * front_px_world
    front_x = np.rint(cf + saved_offsets).astype(int)
    back_x = np.rint(cb - saved_offsets * front_px_world / back_px_world).astype(int)
    front_srgb = front_rgb[row_front, front_x]
    back_srgb = back_rgb[row_back, back_x]
    # small organic puff jitter, enough to break a printed-photo regularity
    x += rng.normal(0, 0.012, SHEEP_COUNT)
    y += rng.normal(0, 0.012, SHEEP_COUNT)
    z += rng.normal(0, 0.004, SHEEP_COUNT)

    colors = im[py, px].astype(np.float32) / 255.0
    # Store the original sRGB bytes; JS does the sRGB -> linear conversion.
    srgb = np.clip(np.round(colors * 255), 0, 255).astype(np.uint8)

    positions = np.stack([x, y, z], axis=1).astype(np.float32)
    groups = group[py, px].astype(np.uint8)

    # The white head should read as a soft, rounded cone that is clearly
    # narrower than the wool body and the horn curls.  Compress only the head
    # (and its eye points) in depth, tapering from a wider neck to a narrower
    # crown.  An elliptical width profile keeps the crown round instead of
    # giving the cone straight triangular sides.
    head_shape = (groups == 1) | (groups == 3)
    head_top = float(y[head_shape].max())
    head_neck = 0.15
    head_t = np.clip((y - head_neck) / (head_top - head_neck), 0.0, 1.0)
    head_width = 0.36 + 0.30 * np.sqrt(np.maximum(0.0, 1.0 - head_t * head_t))
    z[head_shape] *= head_width[head_shape]

    # Re-project the front/back colours onto the resampled depth, otherwise
    # old horn-edge colours would appear inside the new rounded head.
    front_x = np.clip(np.rint(cf + z / front_px_world).astype(int), 0, fw_px - 1)
    back_x = np.clip(np.rint(cb - z / back_px_world).astype(int), 0, bw_px - 1)
    front_srgb = front_rgb[row_front, front_x]
    back_srgb = back_rgb[row_back, back_x]

    positions[:, 2] = z
    q = np.round(positions * POSITION_QUANT).astype("<i2")
    anchors = select_blessing_anchors(positions, groups)
    anchor_text = ",\n".join(
        "  " + ", ".join(f"{value:.4f}" for value in anchor) for anchor in anchors
    )

    def b64(arr: np.ndarray) -> str:
        return base64.b64encode(np.ascontiguousarray(arr).tobytes()).decode("ascii")

    position_text = b64(q)
    color_text = b64(srgb)
    front_color_text = b64(front_srgb)
    back_color_text = b64(back_srgb)
    group_text = b64(groups)
    # chunk for a readable diff
    chunks = lambda s: ",\n".join(f"  '{s[i:i+140]}'" for i in range(0, len(s), 140))
    counts = {int(g): int((groups == g).sum()) for g in sorted(set(groups.tolist()))}

    module = f'''// Generated by tools/build_sheep_cloud.py from docs/reference-sheep.jpg.
// Do not edit by hand. The cloud is built from the three-view sheet: the side
// view gives the silhouette, while the front/back masks give real z depth and
// their own sampled colours. The shader blends the matching view as you turn.
export const SHEEP_COUNT = {SHEEP_COUNT};
export const SHEEP_GROUPS = Object.freeze({{
  BODY: 0, HEAD: 1, LEGS: 2, EYE_L: 3, EYE_R: 4, BELL: 5, PETALS: 6, HORN: 7, AURA: 8,
}});
export const SHEEP_BLESSING_ANCHORS = new Float32Array([
{anchor_text}
]);
// groups: BODY=0, HEAD=1, LEGS=2, EYE=3, PETALS=6, HORN=7, AURA=8
// counts: {counts!r}
// world bounds: x [{x.min():.3f}, {x.max():.3f}], y [{y.min():.3f}, {y.max():.3f}], z [{z.min():.3f}, {z.max():.3f}]

const POSITION_B64 = [
{chunks(position_text)}
].join('');
const COLOR_B64 = [
{chunks(color_text)}
].join('');
const FRONT_COLOR_B64 = [
{chunks(front_color_text)}
].join('');
const BACK_COLOR_B64 = [
{chunks(back_color_text)}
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
const frontColorBytes = bytesFromBase64(FRONT_COLOR_B64);
const backColorBytes = bytesFromBase64(BACK_COLOR_B64);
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
const frontColors = new Float32Array(SHEEP_COUNT * 3);
for (let i = 0; i < frontColorBytes.length; i += 1) frontColors[i] = linearLut[frontColorBytes[i]];
const backColors = new Float32Array(SHEEP_COUNT * 3);
for (let i = 0; i < backColorBytes.length; i += 1) backColors[i] = linearLut[backColorBytes[i]];
const groups = Float32Array.from(groupBytes);

export function buildSheepCloud() {{
  return {{
    count: SHEEP_COUNT,
    positions,
    colors,
    frontColors,
    backColors,
    groups,
    anchors: SHEEP_BLESSING_ANCHORS,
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
