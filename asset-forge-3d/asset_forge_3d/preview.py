"""Headless 4-angle studio turnaround renderer (Front, Side, Back, 3/4) -> 2x2 contact sheet PNG.

Uses a pure-NumPy z-buffered triangle rasterizer with bilinear UV sampling and 3-point lighting,
so it runs identically on Linux, macOS, and Windows with zero GPU, OpenGL, or Blender dependencies.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .textures import BakedTextureSet
from .validator import ValidationReport


def _look_at(eye: np.ndarray, target: np.ndarray, up: np.ndarray = np.array([0.0, 1.0, 0.0])) -> np.ndarray:
    """Return 4x4 view matrix (world -> camera, camera looks down -Z)."""
    f = target - eye
    f = f / max(float(np.linalg.norm(f)), 1e-8)
    s = np.cross(f, up)
    sn = float(np.linalg.norm(s))
    if sn < 1e-6:
        s = np.array([1.0, 0.0, 0.0])
    else:
        s = s / sn
    u = np.cross(s, f)
    M = np.eye(4, dtype=np.float64)
    M[0, :3] = s
    M[1, :3] = u
    M[2, :3] = -f
    M[0, 3] = -np.dot(s, eye)
    M[1, 3] = -np.dot(u, eye)
    M[2, 3] = np.dot(f, eye)
    return M


def _make_studio_bg(size: int) -> np.ndarray:
    """Create a subtle vertical studio gradient backdrop (float32 RGB in [0, 1])."""
    y = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    top = np.array([0.16, 0.18, 0.23], dtype=np.float32)
    mid = np.array([0.13, 0.15, 0.19], dtype=np.float32)
    bot = np.array([0.09, 0.10, 0.13], dtype=np.float32)
    bg = np.where(y < 0.65, top * (1.0 - y / 0.65) + mid * (y / 0.65), mid * (1.0 - (y - 0.65) / 0.35) + bot * ((y - 0.65) / 0.35))
    return np.broadcast_to(bg[:, None, :], (size, size, 3)).copy()


def _rasterize_view(
    verts: np.ndarray,
    faces: np.ndarray,
    uvs: np.ndarray,
    face_normals: np.ndarray,
    tex_arr: np.ndarray,
    eye: np.ndarray,
    target: np.ndarray,
    ortho_half: float,
    size: int = 512,
) -> Image.Image:
    """Rasterize textured shaded mesh from an orthographic studio camera."""
    V = _look_at(eye, target)
    R = V[:3, :3]

    # Transform vertices to camera space
    v_h = np.hstack([verts, np.ones((len(verts), 1), dtype=np.float64)])
    v_cam = (v_h @ V.T)[:, :3]
    n_cam = face_normals @ R.T

    # Screen coordinates: camera X in [-ortho_half, ortho_half] -> [0, size-1], camera Y -> [size-1, 0]
    scale = (size * 0.5) / max(ortho_half, 1e-6)
    sx = v_cam[:, 0] * scale + size * 0.5
    sy = -v_cam[:, 1] * scale + size * 0.5
    sz = -v_cam[:, 2]  # depth in front of camera (smaller = closer)

    color_buf = _make_studio_bg(size)
    z_buf = np.full((size, size), np.inf, dtype=np.float32)

    # Subtle ground shadow ellipse under model center (y=0)
    g_cam = (V @ np.array([target[0], 0.0, target[2], 1.0]))[:3]
    gx_c = g_cam[0] * scale + size * 0.5
    gy_c = -g_cam[1] * scale + size * 0.5
    yy, xx = np.mgrid[0:size, 0:size]
    rx = size * 0.30
    ry = max(size * 0.06, abs(eye[1] - target[1]) / max(float(np.linalg.norm(eye - target)), 1e-5) * size * 0.24)
    dist_ell = ((xx - gx_c) / rx) ** 2 + ((yy - gy_c) / ry) ** 2
    shadow_alpha = np.clip(1.0 - dist_ell, 0.0, 1.0) ** 2 * 0.38
    color_buf *= (1.0 - shadow_alpha[:, :, None])

    # 3-point studio lighting in camera space
    L_key = np.array([0.52, 0.68, 0.52], dtype=np.float32)
    L_key /= np.linalg.norm(L_key)
    L_fill = np.array([-0.68, 0.25, 0.38], dtype=np.float32)
    L_fill /= np.linalg.norm(L_fill)
    L_rim = np.array([0.0, 0.55, -0.83], dtype=np.float32)
    L_rim /= np.linalg.norm(L_rim)

    key_col = np.array([1.00, 0.96, 0.90], dtype=np.float32)
    fill_col = np.array([0.36, 0.44, 0.58], dtype=np.float32)
    rim_col = np.array([0.35, 0.42, 0.55], dtype=np.float32)
    amb_col = np.array([0.28, 0.30, 0.34], dtype=np.float32)

    th, tw = tex_arr.shape[:2]

    # Pre-compute per-face lighting and backface cull (in camera space, visible faces have n_cam.z > -0.05)
    f0 = faces[:, 0]
    f1 = faces[:, 1]
    f2 = faces[:, 2]

    # 2D signed area in screen space (backface cull)
    x0_all, y0_all = sx[f0], sy[f0]
    x1_all, y1_all = sx[f1], sy[f1]
    x2_all, y2_all = sx[f2], sy[f2]
    area2 = (x1_all - x0_all) * (y2_all - y0_all) - (y1_all - y0_all) * (x2_all - x0_all)

    visible = np.where((n_cam[:, 2] > -0.08) & (np.abs(area2) > 1e-4))[0]

    for fi in visible:
        i0, i1, i2 = faces[fi]
        x0, y0, z0 = sx[i0], sy[i0], sz[i0]
        x1, y1, z1 = sx[i1], sy[i1], sz[i1]
        x2, y2, z2 = sx[i2], sy[i2], sz[i2]

        min_x = max(0, int(math.floor(min(x0, x1, x2))))
        max_x = min(size - 1, int(math.ceil(max(x0, x1, x2))))
        min_y = max(0, int(math.floor(min(y0, y1, y2))))
        max_y = min(size - 1, int(math.ceil(max(y0, y1, y2))))
        if min_x > max_x or min_y > max_y:
            continue

        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-6:
            continue
        inv_d = 1.0 / denom

        xs = np.arange(min_x, max_x + 1, dtype=np.float32) + 0.5
        ys = np.arange(min_y, max_y + 1, dtype=np.float32) + 0.5
        gx, gy = np.meshgrid(xs, ys)

        w0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) * inv_d
        w1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) * inv_d
        w2 = 1.0 - w0 - w1

        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not np.any(inside):
            continue

        z_sub = z_buf[min_y : max_y + 1, min_x : max_x + 1]
        z_interp = w0 * z0 + w1 * z1 + w2 * z2
        mask = inside & (z_interp < z_sub)
        if not np.any(mask):
            continue

        z_sub[mask] = z_interp[mask]

        # Interpolate UV & sample baked albedo texture
        u = w0[mask] * uvs[i0, 0] + w1[mask] * uvs[i1, 0] + w2[mask] * uvs[i2, 0]
        v = w0[mask] * uvs[i0, 1] + w1[mask] * uvs[i1, 1] + w2[mask] * uvs[i2, 1]
        tx = np.clip((u * (tw - 1)).astype(np.int32), 0, tw - 1)
        ty = np.clip(((1.0 - v) * (th - 1)).astype(np.int32), 0, th - 1)
        albedo = tex_arr[ty, tx]

        # Compute 3-point lighting for this face normal
        n = n_cam[fi].astype(np.float32)
        n_len = float(np.linalg.norm(n))
        if n_len > 1e-6:
            n = n / n_len
        diff_key = max(0.0, float(np.dot(n, L_key)))
        diff_fill = max(0.0, float(np.dot(n, L_fill)))
        rim = (1.0 - max(0.0, float(n[2]))) ** 2.2 * max(0.0, float(np.dot(n, L_rim)) * 0.5 + 0.5)
        light = amb_col + key_col * (diff_key * 0.88) + fill_col * (diff_fill * 0.55) + rim_col * (rim * 0.45)

        shaded = np.clip(albedo * light[None, :], 0.0, 1.0)
        sub_col = color_buf[min_y : max_y + 1, min_x : max_x + 1]
        sub_col[mask] = shaded

    # Gamma lift slightly for crisp sRGB display
    rgb = np.clip(color_buf, 0.0, 1.0)
    return Image.fromarray((rgb * 255.0).astype(np.uint8), mode="RGB")


def render_turnaround(
    baked: BakedTextureSet,
    out_path: str | Path,
    panel_size: int = 512,
    validation: ValidationReport | None = None,
) -> Path:
    """Render a 2x2 studio turnaround PNG (Front, Side, Back, 3/4) and save to out_path."""
    mesh = baked.combined_mesh
    verts = np.asarray(mesh.vertices, dtype=np.float64)
    faces = np.asarray(mesh.faces, dtype=np.int64)
    uvs = np.asarray(baked.combined_uvs, dtype=np.float64)
    f_normals = np.asarray(mesh.face_normals, dtype=np.float64)
    tex_arr = np.asarray(baked.albedo_image.convert("RGB"), dtype=np.float32) / 255.0

    bmin, bmax = mesh.bounds
    center = (bmin + bmax) * 0.5
    dims = bmax - bmin
    radius = float(np.linalg.norm(dims)) * 0.5
    ortho_half = max(radius * 1.18, 0.1)
    dist = max(radius * 4.0, 2.0)

    # 4 canonical angles: Front (+Z), Side Right (+X), Back (-Z), 3/4 Iso (+X, +Y, +Z)
    views = [
        ("FRONT (+Z)", center + np.array([0.0, radius * 0.12, dist])),
        ("SIDE (+X)", center + np.array([dist, radius * 0.12, 0.0])),
        ("BACK (-Z)", center + np.array([0.0, radius * 0.12, -dist])),
        ("3/4 ISO", center + np.array([dist * 0.68, dist * 0.46, dist * 0.68])),
    ]

    panels = [
        _rasterize_view(verts, faces, uvs, f_normals, tex_arr, eye, center, ortho_half, size=panel_size)
        for _, eye in views
    ]

    # Assemble 2x2 contact sheet with crisp header & footer
    header_h = 44
    footer_h = 38
    gap = 4
    W = panel_size * 2 + gap * 3
    H = header_h + panel_size * 2 + gap * 3 + footer_h
    sheet = Image.new("RGB", (W, H), (16, 18, 24))
    draw = ImageDraw.Draw(sheet)

    try:
        font_title = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 17)
        font_label = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13)
        font_meta = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 13)
    except Exception:
        font_title = ImageFont.load_default()
        font_label = font_title
        font_meta = font_title

    # Header bar
    draw.rectangle([0, 0, W, header_h], fill=(22, 26, 35))
    draw.text((14, 12), f"ASSET FORGE 3D  |  {baked.model_name}", fill=(235, 240, 248), font=font_title)

    # Paste 4 panels + corner badges
    coords = [
        (gap, header_h + gap),
        (gap * 2 + panel_size, header_h + gap),
        (gap, header_h + gap * 2 + panel_size),
        (gap * 2 + panel_size, header_h + gap * 2 + panel_size),
    ]
    for (label, _), panel, (px, py) in zip(views, panels, coords):
        sheet.paste(panel, (px, py))
        # Subtle badge
        draw.rectangle([px + 10, py + 10, px + 112, py + 32], fill=(15, 18, 24))
        draw.rectangle([px + 10, py + 10, px + 112, py + 32], outline=(68, 78, 96), width=1)
        draw.text((px + 18, py + 14), label, fill=(215, 224, 240), font=font_label)

    # Footer bar with stats & validation status
    fy = H - footer_h
    draw.rectangle([0, fy, W, H], fill=(22, 26, 35))
    stats_str = (
        f"Tris: {len(faces):,}   |   Parts: {len(baked.parts)}   |   "
        f"Size: {dims[0]:.2f} x {dims[1]:.2f} x {dims[2]:.2f} m   |   "
        f"Atlas: {baked.atlas_size}x{baked.atlas_size}"
    )
    draw.text((14, fy + 11), stats_str, fill=(180, 192, 212), font=font_meta)

    if validation is not None:
        badge_txt = "VALID" if validation.passed else "FAIL"
        badge_bg = (34, 128, 72) if validation.passed else (178, 48, 48)
        bx0 = W - 86
        draw.rectangle([bx0, fy + 7, W - 12, fy + 31], fill=badge_bg)
        draw.text((bx0 + 16, fy + 11), badge_txt, fill=(255, 255, 255), font=font_label)

    out_file = Path(out_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(str(out_file), format="PNG")
    return out_file
