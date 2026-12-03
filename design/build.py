#!/usr/bin/env python3
"""BreathSafe v3 — FigCraft UI/UX generator (stdlib only).

Connects to the running FigCraft desktop control port at 127.0.0.1:7979,
creates a new document with 1 compact Token & Component frame plus all 12
mobile frames (390x844) from Design.md (13 frames total), saves the .figcraft file, and exports
PNGs to design/export/.
"""

from __future__ import annotations

import json
import socket
import time
from pathlib import Path
from typing import Any

HOST = "127.0.0.1"
PORT = 7979

DESIGN_DIR = Path(__file__).resolve().parent
FIGCRAFT_PATH = DESIGN_DIR / "BreathSafe-v3.figcraft"
EXPORT_DIR = DESIGN_DIR / "export"
LOGO_PATH = DESIGN_DIR.parent / "assets" / "breathsafe-clean.png"
LOGO_RATIO = 623 / 720  # width / height of that file

FRAME_W = 390
FRAME_H = 844
MARGIN = 20
CONTENT_W = FRAME_W - MARGIN * 2  # 350
GRID_GAP_X = 72
GRID_GAP_Y = 84
GRID_COLS = 4

# Design tokens strictly from Design.md
TOKENS = {
    "canvas": "#F5F8F7",
    "surface": "#FFFFFF",
    "ink": "#0F2A36",
    "ink-muted": "#4A5F66",
    "aqua": "#B5D9DC",
    "mist": "#D3E4EC",
    # Logo colours. Leaf stays inside the logo so it is never read as band green.
    "brand-navy": "#14395A",
    "brand-teal": "#186060",
    "brand-deep": "#0C234D",
    "brand-leaf": "#68A365",
    "band-green": "#7BD88F",
    "band-yellow": "#FFD54A",
    "band-red": "#FF6B6B",
}

# Neutral / tinted helpers derived from canvas & lavender/blue (never band colors)
PAGE_BG = "#DDE5E4"
BORDER_SUBTLE = "#DAE4E3"
CANVAS_ALT = "#EAF1F0"
AQUA_SOFT = "#E1F0F1"
DOCK_MUTED = "#C3D6DB"

RADIUS_CARD = 32
RADIUS_PILL = 999

BAND_COPY = {
    "hijau": {
        "name": "Hijau",
        "upper": "HIJAU",
        "color": TOKENS["band-green"],
        "shape": "circle",
        "title": "Paparan lebih rendah",
        "action": "Lanjutkan perjalanan",
        "range": "≤ 15,5 µg/m³",
    },
    "kuning": {
        "name": "Kuning",
        "upper": "KUNING",
        "color": TOKENS["band-yellow"],
        "shape": "triangle",
        "title": "Paparan meningkat",
        "action": "Pastikan masker terpasang rapat",
        "range": "15,6 – 55,4 µg/m³",
    },
    "merah": {
        "name": "Merah",
        "upper": "MERAH",
        "color": TOKENS["band-red"],
        "shape": "octagon",
        "title": "Paparan tinggi",
        "action": "Cek masker di titik berhenti aman",
        "range": "≥ 55,5 µg/m³",
    },
}

DOCK_ITEMS = [
    ("Pantau", "radar"),
    ("Riwayat", "history"),
    ("Komunitas", "community"),
    ("Pengaturan", "settings"),
]


class FigCraftError(RuntimeError):
    """Raised when FigCraft returns ok=false or an invalid response."""


class FigCraftClient:
    """Line-delimited JSON TCP client for FigCraft control channel."""

    def __init__(self, host: str = HOST, port: int = PORT, timeout: float = 30.0) -> None:
        self.host = host
        self.port = port
        self.timeout = timeout
        self._sock: socket.socket | None = None
        self._buf = bytearray()
        self._next_id = 1

    def __enter__(self) -> "FigCraftClient":
        self._sock = socket.create_connection((self.host, self.port), timeout=self.timeout)
        self._sock.settimeout(self.timeout)
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self._sock is not None:
            try:
                self._sock.close()
            finally:
                self._sock = None

    def _read_line(self) -> str:
        assert self._sock is not None
        while True:
            nl = self._buf.find(b"\n")
            if nl != -1:
                line = bytes(self._buf[:nl]).decode("utf-8")
                del self._buf[: nl + 1]
                if line.strip():
                    return line
                continue
            chunk = self._sock.recv(65536)
            if not chunk:
                raise FigCraftError("Connection closed by FigCraft before reply arrived")
            self._buf.extend(chunk)

    def execute(self, command: str, params: dict[str, Any] | None = None) -> Any:
        assert self._sock is not None
        req_id = self._next_id
        self._next_id += 1
        payload = {
            "id": req_id,
            "method": "engine.execute",
            "params": {
                "command": command,
                "params": params or {},
            },
        }
        raw = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8")
        self._sock.sendall(raw)

        reply = json.loads(self._read_line())
        if not isinstance(reply, dict):
            raise FigCraftError(f"Unexpected reply type for {command}: {reply!r}")
        if not reply.get("ok"):
            err = reply.get("error") or reply
            raise FigCraftError(f"Command '{command}' failed: {err}")
        return reply.get("result")


class FontContext:
    """Resolves Urbanist or a fallback sans font and maps weights to valid styles."""

    def __init__(self, family: str, available_styles: list[str]) -> None:
        self.family = family
        self.available_styles = available_styles

    def style_for(self, weight: str) -> str:
        candidates = {
            "regular": ["Regular", "Normal", "Book"],
            "medium": ["Medium", "Regular"],
            "semibold": ["SemiBold", "Semi Bold", "DemiBold", "Medium", "Bold"],
            "bold": ["Bold", "SemiBold", "Heavy"],
            "extrabold": ["ExtraBold", "Extra Bold", "Black", "Heavy", "Bold"],
        }.get(weight.lower(), ["Regular"])
        lower_map = {s.lower(): s for s in self.available_styles}
        for c in candidates:
            if c.lower() in lower_map:
                return lower_map[c.lower()]
        if self.available_styles:
            return self.available_styles[0]
        return "Bold" if weight.lower() in ("semibold", "bold", "extrabold") else "Regular"


def _extract_styles(result: Any) -> list[str]:
    if isinstance(result, list):
        items = result
    elif isinstance(result, dict):
        items = result.get("styles") or result.get("fonts") or result.get("data") or []
    else:
        return []
    styles: list[str] = []
    for item in items:
        if isinstance(item, str):
            styles.append(item)
        elif isinstance(item, dict):
            s = item.get("style") or item.get("fontStyle") or item.get("name")
            if isinstance(s, str):
                styles.append(s)
    return styles


def resolve_font(client: FigCraftClient) -> FontContext:
    """Use Urbanist if installed or downloadable; otherwise pick a clean fallback."""
    try:
        styles = _extract_styles(client.execute("text.fonts", {"family": "Urbanist"}))
        if styles:
            return FontContext("Urbanist", styles)
    except FigCraftError:
        pass

    try:
        dl = client.execute("font.download", {"family": "Urbanist"})
        deadline = time.monotonic() + 18.0
        while isinstance(dl, dict) and dl.get("state") == "downloading" and time.monotonic() < deadline:
            time.sleep(0.5)
            dl = client.execute("font.download", {"family": "Urbanist"})
        if isinstance(dl, dict) and dl.get("state") == "installed":
            styles = _extract_styles(client.execute("text.fonts", {"family": "Urbanist"}))
            return FontContext("Urbanist", styles or ["Regular", "Medium", "SemiBold", "Bold", "ExtraBold"])
    except FigCraftError:
        pass

    for fallback in ("Plus Jakarta Sans", "Inter", "SF Pro Display", "Helvetica Neue", "Arial"):
        try:
            styles = _extract_styles(client.execute("text.fonts", {"family": fallback}))
            if styles:
                return FontContext(fallback, styles)
        except FigCraftError:
            continue

    return FontContext("Helvetica Neue", ["Regular", "Medium", "Bold"])


# ---------------------------------------------------------------------------
# Low-level node creation helpers
# ---------------------------------------------------------------------------

def _node_id(res: Any) -> str:
    if isinstance(res, dict):
        if "id" in res and isinstance(res["id"], (int, str)):
            return res["id"]
        node = res.get("node")
        if isinstance(node, dict) and isinstance(node.get("id"), (int, str)):
            return node["id"]
    raise FigCraftError(f"Could not extract node id from result: {res!r}")


def create_node(
    client: FigCraftClient,
    node_type: str,
    parent: str,
    x: float,
    y: float,
    width: float | None = None,
    height: float | None = None,
    name: str | None = None,
    props: dict[str, Any] | None = None,
    extra: dict[str, Any] | None = None,
) -> str:
    params: dict[str, Any] = {
        "type": node_type,
        "parent": parent,
        "x": round(x, 2),
        "y": round(y, 2),
        "select": False,
    }
    if width is not None:
        params["width"] = round(width, 2)
    if height is not None:
        params["height"] = round(height, 2)
    if name:
        params["name"] = name
    if props:
        params["props"] = props
    if extra:
        params.update(extra)
    return _node_id(client.execute("node.create", params))


def make_frame(
    client: FigCraftClient,
    parent: str | None,
    name: str,
    x: float,
    y: float,
    w: float,
    h: float,
    fill: str = TOKENS["canvas"],
    radius: float | list[float] = 0,
    clip: bool = True,
    stroke: str | None = None,
    stroke_weight: float = 1.5,
) -> str:
    props: dict[str, Any] = {
        "fill": fill,
        "cornerRadius": radius,
        "clip": clip,
    }
    if stroke:
        props["stroke"] = stroke
        props["strokeWeight"] = stroke_weight
        props["strokeAlign"] = "inside"
    params: dict[str, Any] = {
        "type": "frame",
        "name": name,
        "x": round(x, 2),
        "y": round(y, 2),
        "width": round(w, 2),
        "height": round(h, 2),
        "props": props,
        "select": False,
    }
    if parent is not None:
        params["parent"] = parent
    return _node_id(client.execute("node.create", params))


def rect(
    client: FigCraftClient,
    parent: str,
    x: float,
    y: float,
    w: float,
    h: float,
    fill: str = TOKENS["surface"],
    radius: float | list[float] = 0,
    stroke: str | None = None,
    stroke_weight: float = 1.5,
    dashes: list[float] | None = None,
    opacity: float = 1.0,
    name: str | None = None,
) -> str:
    props: dict[str, Any] = {
        "fill": fill,
        "cornerRadius": radius,
        "opacity": opacity,
    }
    if stroke:
        props["stroke"] = stroke
        props["strokeWeight"] = stroke_weight
        props["strokeAlign"] = "inside"
    if dashes:
        props["dashes"] = dashes
    return create_node(client, "rectangle", parent, x, y, w, h, name=name, props=props)


def circle(
    client: FigCraftClient,
    parent: str,
    x: float,
    y: float,
    size: float,
    fill: str = TOKENS["surface"],
    stroke: str | None = None,
    stroke_weight: float = 1.5,
    opacity: float = 1.0,
    name: str | None = None,
    h: float | None = None,
) -> str:
    props: dict[str, Any] = {"fill": fill, "opacity": opacity}
    if stroke:
        props["stroke"] = stroke
        props["strokeWeight"] = stroke_weight
        props["strokeAlign"] = "inside"
    return create_node(client, "ellipse", parent, x, y, size, h or size, name=name, props=props)


def line_seg(
    client: FigCraftClient,
    parent: str,
    x: float,
    y: float,
    w: float,
    color: str = BORDER_SUBTLE,
    weight: float = 1.0,
    opacity: float = 1.0,
    name: str | None = None,
) -> str:
    """Horizontal divider rendered as a pill-rounded rectangle (always >0px high)."""
    h = max(1.0, weight)
    return rect(client, parent, x, y, w, h, fill=color, radius=h / 2, opacity=opacity, name=name or "divider")


def vector_points(
    client: FigCraftClient,
    parent: str,
    x: float,
    y: float,
    points: list[tuple[float, float]],
    w: float | None = None,
    h: float | None = None,
    fill: str = "none",
    stroke: str | None = TOKENS["ink"],
    stroke_weight: float = 2.0,
    closed: bool = False,
    opacity: float = 1.0,
    name: str | None = None,
) -> str:
    """Place a polyline/polygon vector preserving point coordinates in parent space."""
    min_x = min(px for px, _ in points)
    min_y = min(py for _, py in points)
    norm = [[round(px - min_x, 2), round(py - min_y, 2)] for px, py in points]
    props: dict[str, Any] = {
        "fill": fill,
        "opacity": opacity,
        "strokeCap": "round",
        "strokeJoin": "round",
    }
    if stroke:
        props["stroke"] = stroke
        props["strokeWeight"] = stroke_weight
    return create_node(
        client,
        "vector",
        parent,
        x + min_x,
        y + min_y,
        width=w,
        height=h,
        name=name,
        props=props,
        extra={"points": norm, "closed": closed},
    )


def vector_path(
    client: FigCraftClient,
    parent: str,
    x: float,
    y: float,
    path_data: str,
    w: float | None = None,
    h: float | None = None,
    fill: str = "none",
    stroke: str | None = TOKENS["ink"],
    stroke_weight: float = 2.0,
    closed: bool = False,
    opacity: float = 1.0,
    name: str | None = None,
) -> str:
    props: dict[str, Any] = {
        "fill": fill,
        "opacity": opacity,
        "strokeCap": "round",
        "strokeJoin": "round",
    }
    if stroke:
        props["stroke"] = stroke
        props["strokeWeight"] = stroke_weight
    return create_node(
        client,
        "vector",
        parent,
        x,
        y,
        width=w,
        height=h,
        name=name,
        props=props,
        extra={"path": path_data, "closed": closed},
    )


def text_node(
    client: FigCraftClient,
    fonts: FontContext,
    parent: str,
    x: float,
    y: float,
    w: float,
    content: str,
    size: float = 16,
    weight: str = "regular",
    color: str = TOKENS["ink"],
    align: str = "left",
    line_height: str | float = "130%",
    letter_spacing: str | float | None = None,
    opacity: float = 1.0,
    name: str | None = None,
) -> str:
    # Design.md minimum text size for UI is 13px
    safe_size = max(13, size)
    props: dict[str, Any] = {
        "fontFamily": fonts.family,
        "fontStyle": fonts.style_for(weight),
        "fontSize": safe_size,
        "fill": color,
        "textAlign": align,
        "textAutoResize": "height",
        "lineHeight": line_height,
        "opacity": opacity,
    }
    if letter_spacing is not None:
        props["letterSpacing"] = letter_spacing
    return create_node(
        client,
        "text",
        parent,
        x,
        y,
        width=w,
        name=name or content[:28],
        props=props,
        extra={"characters": content},
    )


# ---------------------------------------------------------------------------
# Icon & composite component helpers
# ---------------------------------------------------------------------------

def draw_band_icon(
    client: FigCraftClient,
    parent: str,
    band: str,
    x: float,
    y: float,
    size: float = 24,
    fill: str = TOKENS["ink"],
    accent: str | None = None,
) -> None:
    """Draw the mandatory distinct shape per band:
    hijau = circle, kuning = triangle, merah = octagon.
    """
    inner = accent or TOKENS["surface"]
    if band == "hijau":
        circle(client, parent, x, y, size, fill=fill, name="icon-band-circle")
        dot = round(size * 0.34, 2)
        circle(
            client,
            parent,
            x + (size - dot) / 2,
            y + (size - dot) / 2,
            dot,
            fill=inner,
            name="icon-band-mark",
        )
    elif band == "kuning":
        pts = [(size * 0.5, 0.0), (size, size * 0.9), (0.0, size * 0.9)]
        vector_points(
            client,
            parent,
            x,
            y + size * 0.05,
            pts,
            w=size,
            h=size * 0.9,
            fill=fill,
            stroke=None,
            closed=True,
            name="icon-band-triangle",
        )
        bar_w = max(2.0, size * 0.12)
        rect(
            client,
            parent,
            x + (size - bar_w) / 2,
            y + size * 0.34,
            bar_w,
            size * 0.28,
            fill=inner,
            radius=bar_w / 2,
            name="icon-band-mark",
        )
        circle(
            client,
            parent,
            x + (size - bar_w) / 2,
            y + size * 0.69,
            bar_w,
            fill=inner,
            name="icon-band-mark",
        )
    else:
        c = size * 0.2929
        pts = [
            (c, 0.0),
            (size - c, 0.0),
            (size, c),
            (size, size - c),
            (size - c, size),
            (c, size),
            (0.0, size - c),
            (0.0, c),
        ]
        vector_points(
            client,
            parent,
            x,
            y,
            pts,
            w=size,
            h=size,
            fill=fill,
            stroke=None,
            closed=True,
            name="icon-band-octagon",
        )
        bar_w = max(2.2, size * 0.13)
        rect(
            client,
            parent,
            x + (size - bar_w) / 2,
            y + size * 0.24,
            bar_w,
            size * 0.34,
            fill=inner,
            radius=bar_w / 2,
            name="icon-band-mark",
        )
        circle(
            client,
            parent,
            x + (size - bar_w) / 2,
            y + size * 0.66,
            bar_w,
            fill=inner,
            name="icon-band-mark",
        )


def draw_icon(
    client: FigCraftClient,
    parent: str,
    kind: str,
    x: float,
    y: float,
    size: float = 20,
    color: str = TOKENS["ink"],
) -> None:
    """Simple geometric vector/shape icons (no text emojis)."""
    s = size
    sw = max(1.8, round(s * 0.095, 2))

    if kind == "arrow_right":
        line_seg(client, parent, x + s * 0.14, y + s * 0.5 - sw / 2, s * 0.68, color=color, weight=sw)
        vector_points(
            client,
            parent,
            x + s * 0.55,
            y + s * 0.24,
            [(0, 0), (s * 0.3, s * 0.26), (0, s * 0.52)],
            stroke=color,
            stroke_weight=sw,
        )
    elif kind == "arrow_left":
        line_seg(client, parent, x + s * 0.18, y + s * 0.5 - sw / 2, s * 0.68, color=color, weight=sw)
        vector_points(
            client,
            parent,
            x + s * 0.15,
            y + s * 0.24,
            [(s * 0.3, 0), (0, s * 0.26), (s * 0.3, s * 0.52)],
            stroke=color,
            stroke_weight=sw,
        )
    elif kind == "play":
        pts = [(0.0, 0.0), (s * 0.68, s * 0.42), (0.0, s * 0.84)]
        vector_points(client, parent, x + s * 0.22, y + s * 0.08, pts, fill=color, stroke=None, closed=True)
    elif kind == "stop":
        r = s * 0.54
        rect(client, parent, x + (s - r) / 2, y + (s - r) / 2, r, r, fill=color, radius=3)
    elif kind == "check":
        pts = [(0.0, s * 0.34), (s * 0.28, s * 0.62), (s * 0.76, 0.0)]
        vector_points(client, parent, x + s * 0.12, y + s * 0.18, pts, stroke=color, stroke_weight=sw * 1.15)
    elif kind == "close":
        vector_points(client, parent, x + s * 0.22, y + s * 0.22, [(0, 0), (s * 0.56, s * 0.56)], stroke=color, stroke_weight=sw)
        vector_points(client, parent, x + s * 0.22, y + s * 0.22, [(s * 0.56, 0), (0, s * 0.56)], stroke=color, stroke_weight=sw)
    elif kind == "pin":
        circle(client, parent, x + s * 0.2, y + s * 0.08, s * 0.6, fill="none", stroke=color, stroke_weight=sw)
        circle(client, parent, x + s * 0.4, y + s * 0.28, s * 0.2, fill=color)
        vector_points(
            client,
            parent,
            x + s * 0.24,
            y + s * 0.58,
            [(0, 0), (s * 0.26, s * 0.34), (s * 0.52, 0)],
            stroke=color,
            stroke_weight=sw,
        )
    elif kind == "shield":
        pts = [
            (s * 0.4, 0.0),
            (s * 0.8, s * 0.14),
            (s * 0.8, s * 0.48),
            (s * 0.4, s * 0.86),
            (0.0, s * 0.48),
            (0.0, s * 0.14),
        ]
        vector_points(client, parent, x + s * 0.1, y + s * 0.07, pts, fill="none", stroke=color, stroke_weight=sw, closed=True)
        vector_points(
            client,
            parent,
            x + s * 0.3,
            y + s * 0.34,
            [(0, s * 0.14), (s * 0.14, s * 0.28), (s * 0.4, 0)],
            stroke=color,
            stroke_weight=sw,
        )
    elif kind == "clock":
        circle(client, parent, x + s * 0.1, y + s * 0.1, s * 0.8, fill="none", stroke=color, stroke_weight=sw)
        vector_points(
            client,
            parent,
            x + s * 0.5,
            y + s * 0.28,
            [(0, 0), (0, s * 0.24), (s * 0.18, s * 0.32)],
            stroke=color,
            stroke_weight=sw,
        )
    elif kind == "droplet":
        pts = [(s * 0.34, 0.0), (s * 0.68, s * 0.48), (s * 0.54, s * 0.82), (s * 0.14, s * 0.82), (0.0, s * 0.48)]
        vector_points(client, parent, x + s * 0.16, y + s * 0.09, pts, fill="none", stroke=color, stroke_weight=sw, closed=True)
    elif kind == "wave":
        pts = [
            (0.0, s * 0.35),
            (s * 0.18, s * 0.35),
            (s * 0.32, 0.0),
            (s * 0.5, s * 0.64),
            (s * 0.66, s * 0.2),
            (s * 0.84, s * 0.35),
        ]
        vector_points(client, parent, x + s * 0.08, y + s * 0.18, pts, stroke=color, stroke_weight=sw)
    elif kind == "trash":
        line_seg(client, parent, x + s * 0.16, y + s * 0.24, s * 0.68, color=color, weight=sw)
        rect(client, parent, x + s * 0.36, y + s * 0.1, s * 0.28, s * 0.14, fill="none", stroke=color, stroke_weight=sw, radius=2)
        rect(client, parent, x + s * 0.24, y + s * 0.26, s * 0.52, s * 0.62, fill="none", stroke=color, stroke_weight=sw, radius=4)
    elif kind == "radar":
        circle(client, parent, x + s * 0.12, y + s * 0.12, s * 0.76, fill="none", stroke=color, stroke_weight=sw)
        circle(client, parent, x + s * 0.36, y + s * 0.36, s * 0.28, fill=color)
    elif kind == "history":
        rect(client, parent, x + s * 0.16, y + s * 0.14, s * 0.68, s * 0.72, fill="none", stroke=color, stroke_weight=sw, radius=4)
        line_seg(client, parent, x + s * 0.3, y + s * 0.38, s * 0.4, color=color, weight=sw)
        line_seg(client, parent, x + s * 0.3, y + s * 0.56, s * 0.28, color=color, weight=sw)
    elif kind == "community":
        circle(client, parent, x + s * 0.18, y + s * 0.16, s * 0.28, fill="none", stroke=color, stroke_weight=sw)
        circle(client, parent, x + s * 0.54, y + s * 0.22, s * 0.24, fill="none", stroke=color, stroke_weight=sw)
        vector_points(client, parent, x + s * 0.1, y + s * 0.56, [(0, s * 0.24), (s * 0.14, 0), (s * 0.34, 0), (s * 0.48, s * 0.24)], stroke=color, stroke_weight=sw)
        vector_points(client, parent, x + s * 0.52, y + s * 0.58, [(0, 0), (s * 0.24, 0), (s * 0.34, s * 0.22)], stroke=color, stroke_weight=sw)
    elif kind == "settings":
        circle(client, parent, x + s * 0.26, y + s * 0.26, s * 0.48, fill="none", stroke=color, stroke_weight=sw)
        for dx, dy in [(0.45, 0.04), (0.45, 0.86), (0.04, 0.45), (0.86, 0.45)]:
            circle(client, parent, x + s * dx, y + s * dy, s * 0.1, fill=color)
    elif kind == "mask":
        # Stylized protective face mask silhouette
        pts = [
            (0.0, s * 0.12),
            (s * 0.4, 0.0),
            (s * 0.8, s * 0.12),
            (s * 0.74, s * 0.56),
            (s * 0.4, s * 0.72),
            (s * 0.06, s * 0.56),
        ]
        vector_points(client, parent, x + s * 0.1, y + s * 0.14, pts, fill="none", stroke=color, stroke_weight=sw * 1.15, closed=True)
        line_seg(client, parent, x + s * 0.26, y + s * 0.38, s * 0.48, color=color, weight=sw)
        line_seg(client, parent, x + s * 0.3, y + s * 0.54, s * 0.4, color=color, weight=sw)


def draw_organic_blobs(
    client: FigCraftClient,
    parent: str,
    w: float,
    h: float,
    primary_color: str,
    secondary_color: str,
    opacity: float = 0.45,
) -> None:
    """Layer soft organic blobs inside a clipped hero container (reference UI:UX.jpg style)."""
    circle(client, parent, w * 0.62, -h * 0.22, w * 0.56, fill=primary_color, opacity=opacity, name="deco-blob-1")
    circle(client, parent, -w * 0.18, h * 0.56, w * 0.46, fill=secondary_color, opacity=opacity * 0.85, name="deco-blob-2")
    vector_path(
        client,
        parent,
        w * 0.38,
        h * 0.44,
        "M 0 60 C 24 10 88 0 132 28 C 176 56 172 118 124 136 C 76 154 -18 100 0 60 Z",
        w=160,
        h=140,
        fill=primary_color,
        stroke=None,
        closed=True,
        opacity=opacity * 0.6,
        name="deco-organic-wave",
    )


def draw_status_bar(
    client: FigCraftClient,
    fonts: FontContext,
    parent: str,
    ink_color: str = TOKENS["ink"],
) -> None:
    text_node(client, fonts, parent, 24, 14, 60, "09:41", size=13, weight="bold", color=ink_color, name="status-time")
    # Dynamic-island / speaker pill
    rect(client, parent, 145, 11, 100, 22, fill=TOKENS["ink"], radius=RADIUS_PILL, name="status-notch")
    # Signal bars (4 ascending rectangles)
    for idx, bh in enumerate((5, 7, 9, 11)):
        rect(client, parent, 314 + idx * 4, 24 - bh, 2.5, bh, fill=ink_color, radius=1)
    # Battery
    rect(client, parent, 338, 14, 24, 12, fill="none", stroke=ink_color, stroke_weight=1.4, radius=3)
    rect(client, parent, 340, 16, 17, 8, fill=ink_color, radius=1.5)
    rect(client, parent, 363, 18, 2, 4, fill=ink_color, radius=1)


def place_logo(client: FigCraftClient, parent: str, x: float, y: float, height: float) -> int:
    """Official logo (transparent PNG), scaled to `height`."""
    return _node_id(client.execute("file.placeImage", {
        "path": str(LOGO_PATH), "parent": parent, "x": x, "y": y,
        "width": round(height * LOGO_RATIO, 2), "height": height, "name": "logo-breathsafe"}))


def draw_menu_button(client: FigCraftClient, parent: str, x: float, y: float) -> None:
    """Opens the side menu (screen 12)."""
    rect(client, parent, x, y, 40, 40, fill=TOKENS["surface"], radius=RADIUS_PILL, stroke=BORDER_SUBTLE, stroke_weight=1, name="btn-menu")
    for offset in (13, 19, 25):
        line_seg(client, parent, x + 11, y + offset, 18, color=TOKENS["ink"], weight=2.2)


def draw_simulasi_badge(
    client: FigCraftClient,
    fonts: FontContext,
    parent: str,
    x: float,
    y: float,
) -> None:
    badge_w = 130
    badge_h = 30
    rect(
        client,
        parent,
        x,
        y,
        badge_w,
        badge_h,
        fill=TOKENS["surface"],
        radius=RADIUS_PILL,
        stroke=TOKENS["ink"],
        stroke_weight=1.4,
        name="badge-data-simulasi",
    )
    circle(client, parent, x + 10, y + 11, 8, fill=TOKENS["aqua"], stroke=TOKENS["ink"], stroke_weight=1.0)
    text_node(
        client,
        fonts,
        parent,
        x + 22,
        y + 7,
        badge_w - 28,
        "DATA SIMULASI",
        size=13,
        weight="bold",
        color=TOKENS["ink"],
        line_height="115%",
    )


def draw_pill_button(
    client: FigCraftClient,
    fonts: FontContext,
    parent: str,
    x: float,
    y: float,
    w: float,
    h: float,
    label: str,
    fill: str = TOKENS["brand-navy"],
    text_color: str = TOKENS["surface"],
    stroke: str | None = None,
    icon_kind: str | None = "arrow_right",
    icon_badge_fill: str = TOKENS["surface"],
    icon_color: str = TOKENS["ink"],
) -> None:
    rect(
        client,
        parent,
        x,
        y,
        w,
        h,
        fill=fill,
        radius=RADIUS_PILL,
        stroke=stroke,
        stroke_weight=1.5,
        name=f"btn-{label[:18]}",
    )
    if icon_kind:
        text_node(
            client,
            fonts,
            parent,
            x + 24,
            y + (h - 20) / 2,
            w - 82,
            label,
            size=16,
            weight="bold",
            color=text_color,
            align="center",
            line_height="120%",
        )
        badge_s = max(36, h - 16)
        bx = x + w - badge_s - 8
        by = y + (h - badge_s) / 2
        circle(client, parent, bx, by, badge_s, fill=icon_badge_fill)
        draw_icon(client, parent, icon_kind, bx + (badge_s - 18) / 2, by + (badge_s - 18) / 2, size=18, color=icon_color)
    else:
        text_node(
            client,
            fonts,
            parent,
            x + 16,
            y + (h - 20) / 2,
            w - 32,
            label,
            size=16,
            weight="bold",
            color=text_color,
            align="center",
            line_height="120%",
        )


def draw_dock(
    client: FigCraftClient,
    fonts: FontContext,
    parent: str,
    active_tab: str,
    y: float = 754,
) -> None:
    """Floating dark pill bottom dock: Pantau · Riwayat · Komunitas · Pengaturan."""
    dock_x = MARGIN
    dock_y = y
    dock_w = CONTENT_W  # 350
    dock_h = 68
    rect(client, parent, dock_x, dock_y, dock_w, dock_h, fill=TOKENS["brand-navy"], radius=RADIUS_PILL, name="bottom-dock")

    slot_widths = [78, 78, 88, 90]  # sums to 334, + 8px padding each side = 350
    cursor_x = dock_x + 8
    for (label, icon_name), sw in zip(DOCK_ITEMS, slot_widths):
        is_active = label == active_tab
        if is_active:
            rect(
                client,
                parent,
                cursor_x,
                dock_y + 8,
                sw,
                dock_h - 16,
                fill=TOKENS["canvas"],
                radius=RADIUS_PILL,
                name=f"dock-active-{label}",
            )
            fg = TOKENS["ink"]
            wt = "bold"
        else:
            fg = DOCK_MUTED
            wt = "medium"
        draw_icon(client, parent, icon_name, cursor_x + (sw - 18) / 2, dock_y + 13, size=18, color=fg)
        text_node(
            client,
            fonts,
            parent,
            cursor_x,
            dock_y + 36,
            sw,
            label,
            size=13,
            weight=wt,
            color=fg,
            align="center",
            line_height="110%",
        )
        cursor_x += sw


def draw_sparkline(
    client: FigCraftClient,
    parent: str,
    x: float,
    y: float,
    w: float,
    h: float,
    values: list[float],
    color: str = TOKENS["ink"],
) -> None:
    lo = min(values)
    hi = max(values)
    span = max(hi - lo, 1.0)
    pts: list[tuple[float, float]] = []
    for idx, val in enumerate(values):
        px = (idx / max(len(values) - 1, 1)) * w
        py = h - ((val - lo) / span) * h
        pts.append((px, py))
    vector_points(client, parent, x, y, pts, stroke=color, stroke_weight=2.2, name="sparkline-curve")
    lx, ly = pts[-1]
    circle(client, parent, x + lx - 3.5, y + ly - 3.5, 7, fill=color)


# ---------------------------------------------------------------------------
# Frame 00: Token Warna & Komponen
# ---------------------------------------------------------------------------

def build_token_frame(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(
        client,
        None,
        "00 Token & Komponen",
        gx,
        gy,
        FRAME_W,
        FRAME_H,
        fill=TOKENS["canvas"],
        radius=28,
        stroke=BORDER_SUBTLE,
    )
    # Header
    text_node(client, fonts, frame_id, 20, 20, 350, "BreathSafe v3", size=28, weight="extrabold")
    text_node(
        client,
        fonts,
        frame_id,
        20,
        56,
        350,
        f"Token Warna, Ikon Band & Komponen • Font: {fonts.family}",
        size=13,
        weight="medium",
        color=TOKENS["ink-muted"],
    )

    # 3x3 Swatch Bento Grid
    swatch_items = [
        ("canvas", TOKENS["canvas"], "Latar utama"),
        ("brand-navy", TOKENS["brand-navy"], "Tombol, dock"),
        ("ink", TOKENS["ink"], "Teks"),
        ("ink-muted", TOKENS["ink-muted"], "Teks sekunder"),
        ("aqua", TOKENS["aqua"], "Standby, deko"),
        ("mist", TOKENS["mist"], "Info, deko"),
        ("band-green", TOKENS["band-green"], "Band hijau"),
        ("band-yellow", TOKENS["band-yellow"], "Band kuning"),
        ("band-red", TOKENS["band-red"], "Band merah"),
    ]
    sw_w = 110
    sw_h = 68
    for idx, (tok_name, hex_val, usage) in enumerate(swatch_items):
        col = idx % 3
        row = idx // 3
        sx = 20 + col * (sw_w + 10)
        sy = 92 + row * (sw_h + 10)
        card = make_frame(
            client,
            frame_id,
            f"token-{tok_name}",
            sx,
            sy,
            sw_w,
            sw_h,
            fill=TOKENS["surface"],
            radius=16,
            stroke=BORDER_SUBTLE,
            stroke_weight=1,
        )
        rect(client, card, 8, 6, sw_w - 16, 20, fill=hex_val, radius=10, stroke=BORDER_SUBTLE, stroke_weight=1)
        text_node(client, fonts, card, 8, 29, sw_w - 16, tok_name, size=13, weight="bold", line_height="110%")
        text_node(client, fonts, card, 8, 46, sw_w - 16, f"{hex_val}", size=13, color=TOKENS["ink-muted"], line_height="110%")

    # Rule callout
    rect(client, frame_id, 20, 324, 350, 48, fill=TOKENS["mist"], radius=14)
    text_node(
        client,
        fonts,
        frame_id,
        28,
        332,
        334,
        "Aturan: warna band hanya untuk paparan, bukan dekorasi",
        size=13,
        weight="bold",
        align="center",
        line_height="125%",
    )

    # Band components (Shape + Word + Color)
    text_node(client, fonts, frame_id, 20, 382, 350, "Ikon & Kartu Band (Teks selalu ink)", size=15, weight="bold")
    for idx, key in enumerate(("hijau", "kuning", "merah")):
        info = BAND_COPY[key]
        bx = 20 + idx * 118
        by = 406
        bcard = make_frame(client, frame_id, f"comp-band-{key}", bx, by, 110, 136, fill=info["color"], radius=RADIUS_CARD)
        circle(client, bcard, 12, 10, 32, fill=TOKENS["surface"])
        draw_band_icon(client, bcard, key, 18, 16, size=20, fill=TOKENS["ink"], accent=info["color"])
        text_node(client, fonts, bcard, 10, 48, 90, info["name"], size=16, weight="extrabold", line_height="115%")
        text_node(client, fonts, bcard, 10, 70, 90, info["range"], size=13, weight="semibold", line_height="120%")
        text_node(client, fonts, bcard, 10, 108, 90, info["shape"].title(), size=13, line_height="115%")

    # Core UI components preview
    text_node(client, fonts, frame_id, 20, 556, 350, "Komponen UI Inti (Radius 32 / Pil 999)", size=15, weight="bold")
    comp_box = make_frame(
        client,
        frame_id,
        "comp-core-box",
        20,
        582,
        350,
        242,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    draw_simulasi_badge(client, fonts, comp_box, 16, 16)
    rect(client, comp_box, 158, 16, 176, 30, fill=TOKENS["aqua"], radius=RADIUS_PILL)
    text_node(client, fonts, comp_box, 166, 22, 160, "Radius 32 · Margin 20", size=13, weight="semibold", align="center")

    draw_pill_button(client, fonts, comp_box, 16, 60, 318, 54, "Tombol Utama ≥48 px", fill=TOKENS["brand-navy"])
    draw_pill_button(
        client,
        fonts,
        comp_box,
        16,
        124,
        318,
        48,
        "Tombol Sekunder",
        fill=TOKENS["canvas"],
        text_color=TOKENS["ink"],
        stroke=TOKENS["ink"],
        icon_kind=None,
    )

    # Mini dock preview inside component box
    rect(client, comp_box, 16, 184, 318, 44, fill=TOKENS["brand-navy"], radius=RADIUS_PILL)
    rect(client, comp_box, 22, 190, 76, 32, fill=TOKENS["canvas"], radius=RADIUS_PILL)
    text_node(client, fonts, comp_box, 22, 198, 76, "Pantau", size=13, weight="bold", align="center")
    text_node(client, fonts, comp_box, 102, 198, 220, "Riwayat · Komunitas · Pengaturan", size=13, color=DOCK_MUTED, align="center")

    return frame_id


# ---------------------------------------------------------------------------
# Screen 01: Onboarding
# ---------------------------------------------------------------------------

def build_01_onboarding(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(client, None, "01 Onboarding", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)

    # Bold lavender hero block with organic blobs (reference UI:UX.jpg top style)
    hero = make_frame(client, frame_id, "onboarding-hero", 0, 0, FRAME_W, 344, fill=TOKENS["aqua"], radius=[0, 0, 32, 32])
    draw_organic_blobs(client, hero, FRAME_W, 344, TOKENS["mist"], TOKENS["canvas"], opacity=0.55)
    draw_status_bar(client, fonts, hero)

    # Brand pill
    rect(client, hero, 20, 56, 146, 36, fill=TOKENS["surface"], radius=RADIUS_PILL)
    place_logo(client, hero, 28, 61, 26)
    text_node(client, fonts, hero, 56, 65, 100, "BreathSafe", size=15, weight="extrabold")

    text_node(
        client,
        fonts,
        hero,
        20,
        112,
        350,
        "Pantau paparan PM2.5 selama shift",
        size=30,
        weight="extrabold",
        line_height="115%",
    )
    text_node(
        client,
        fonts,
        hero,
        20,
        196,
        336,
        "Tiga band yang terbaca sekilas. Catatan shift tetap di HP Anda.",
        size=15,
        weight="medium",
        line_height="135%",
    )

    # 3 band legend pills at bottom of hero
    pill_x = 20
    for key, pw in (("hijau", 98), ("kuning", 108), ("merah", 104)):
        info = BAND_COPY[key]
        rect(client, hero, pill_x, 286, pw, 36, fill=info["color"], radius=RADIUS_PILL, stroke=TOKENS["ink"], stroke_weight=1.2)
        draw_band_icon(client, hero, key, pill_x + 8, 294, size=20, fill=TOKENS["ink"], accent=info["color"])
        text_node(client, fonts, hero, pill_x + 34, 295, pw - 42, info["name"], size=14, weight="bold")
        pill_x += pw + 10

    # Bento card 1: Non-medical disclaimer
    c1 = make_frame(
        client,
        frame_id,
        "card-disclaimer",
        MARGIN,
        362,
        CONTENT_W,
        112,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    circle(client, c1, 16, 18, 44, fill=TOKENS["mist"])
    draw_icon(client, c1, "shield", 27, 29, size=22)
    text_node(client, fonts, c1, 72, 16, 260, "Bukan alat medis", size=17, weight="bold")
    text_node(
        client,
        fonts,
        c1,
        72,
        42,
        262,
        "Menampilkan estimasi paparan debu halus untuk bantu cek masker, bukan diagnosis.",
        size=14,
        color=TOKENS["ink-muted"],
    )

    # Bento card 2: Optional location consent
    c2 = make_frame(client, frame_id, "card-location", MARGIN, 488, CONTENT_W, 148, fill=TOKENS["mist"], radius=RADIUS_CARD)
    circle(client, c2, 16, 16, 44, fill=TOKENS["surface"])
    draw_icon(client, c2, "pin", 27, 27, size=22)
    text_node(client, fonts, c2, 72, 18, 178, "Izin lokasi", size=17, weight="bold")
    rect(client, c2, 238, 18, 96, 28, fill=TOKENS["surface"], radius=RADIUS_PILL)
    text_node(client, fonts, c2, 238, 23, 96, "Opsional", size=13, weight="bold", align="center")
    text_node(
        client,
        fonts,
        c2,
        16,
        70,
        318,
        "Untuk hotspot rute (±200 m) dan deteksi saat berhenti. Tanpa pelacak pihak ketiga.",
        size=14,
        weight="medium",
    )
    text_node(client, fonts, c2, 16, 116, 318, "Ditolak? Shift tetap berjalan penuh di HP.", size=13, weight="semibold")

    # Primary & Skip buttons (>=48px)
    draw_pill_button(client, fonts, frame_id, MARGIN, 666, CONTENT_W, 56, "Aktifkan Lokasi & Lanjut", fill=TOKENS["brand-navy"])
    draw_pill_button(
        client,
        fonts,
        frame_id,
        MARGIN,
        734,
        CONTENT_W,
        52,
        "Lewati Izin Lokasi",
        fill=TOKENS["surface"],
        text_color=TOKENS["ink"],
        stroke=TOKENS["ink"],
        icon_kind=None,
    )
    return frame_id


# ---------------------------------------------------------------------------
# Screen 02: Pantau: standby
# ---------------------------------------------------------------------------

def build_02_standby(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(client, None, "02 Pantau: standby", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)

    # Greeting + avatar + DATA SIMULASI
    draw_menu_button(client, frame_id, MARGIN, 52)
    text_node(client, fonts, frame_id, 76, 52, 154, "Halo, Rider", size=16, weight="bold")
    text_node(client, fonts, frame_id, 76, 74, 154, "Siap mulai shift", size=13, color=TOKENS["ink-muted"])
    draw_simulasi_badge(client, fonts, frame_id, 240, 56)

    # Hero standby block
    hero = make_frame(client, frame_id, "standby-hero", MARGIN, 108, CONTENT_W, 268, fill=TOKENS["aqua"], radius=RADIUS_CARD)
    draw_organic_blobs(client, hero, CONTENT_W, 268, TOKENS["mist"], TOKENS["surface"], opacity=0.4)

    rect(client, hero, 20, 20, 178, 32, fill=TOKENS["surface"], radius=RADIUS_PILL)
    circle(client, hero, 30, 31, 10, fill=TOKENS["aqua"], stroke=TOKENS["ink"], stroke_weight=1.2)
    text_node(client, fonts, hero, 46, 27, 146, "STANDBY • FEED SIAP", size=13, weight="bold")
    circle(client, hero, 290, 16, 40, fill=TOKENS["surface"])
    draw_icon(client, hero, "wave", 300, 26, size=20)

    text_node(client, fonts, hero, 20, 74, 190, "--.-", size=80, weight="extrabold", line_height="100%", letter_spacing=-1.5)
    text_node(client, fonts, hero, 194, 124, 90, "µg/m³", size=18, weight="bold")
    text_node(client, fonts, hero, 20, 174, 310, "Belum ada shift aktif", size=24, weight="bold")
    text_node(
        client,
        fonts,
        hero,
        20,
        212,
        310,
        "Ketuk Mulai Shift untuk kumpulkan rata-rata 1 menit pertama.",
        size=15,
        weight="medium",
    )

    # 2-column Bento grid
    b1 = make_frame(client, frame_id, "bento-feed", MARGIN, 392, 169, 136, fill=TOKENS["surface"], radius=RADIUS_CARD, stroke=BORDER_SUBTLE, stroke_weight=1)
    text_node(client, fonts, b1, 16, 16, 100, "Sumber Feed", size=13, weight="semibold", color=TOKENS["ink-muted"])
    circle(client, b1, 118, 12, 36, fill=TOKENS["mist"])
    draw_icon(client, b1, "wave", 127, 21, size=18)
    text_node(client, fonts, b1, 16, 58, 136, "Simulasi", size=22, weight="bold")
    text_node(client, fonts, b1, 16, 98, 114, "1 Hz • Koreksi RH", size=13, color=TOKENS["ink-muted"])
    draw_icon(client, b1, "arrow_right", 136, 98, size=16)

    b2 = make_frame(client, frame_id, "bento-lokasi", MARGIN + 181, 392, 169, 136, fill=TOKENS["mist"], radius=RADIUS_CARD)
    text_node(client, fonts, b2, 16, 16, 100, "Izin Lokasi", size=13, weight="semibold")
    circle(client, b2, 118, 12, 36, fill=TOKENS["surface"])
    draw_icon(client, b2, "pin", 127, 21, size=18)
    text_node(client, fonts, b2, 16, 58, 136, "Aktif", size=22, weight="bold")
    text_node(client, fonts, b2, 16, 98, 136, "Hotspot & berhenti", size=13, weight="medium")

    # Storage reassurance bento
    info_card = make_frame(
        client,
        frame_id,
        "card-local-note",
        MARGIN,
        536,
        CONTENT_W,
        106,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    circle(client, info_card, 16, 31, 44, fill=AQUA_SOFT)
    draw_icon(client, info_card, "clock", 28, 43, size=20)
    text_node(client, fonts, info_card, 72, 14, 262, "Menit pertama: mengumpulkan data", size=15, weight="bold", line_height="120%")
    text_node(client, fonts, info_card, 72, 56, 262, "Log shift tersimpan offline di HP (IndexedDB).", size=13, color=TOKENS["ink-muted"], line_height="125%")

    draw_pill_button(client, fonts, frame_id, MARGIN, 660, CONTENT_W, 58, "Mulai Shift", fill=TOKENS["brand-navy"], icon_kind="play")
    draw_dock(client, fonts, frame_id, "Pantau")
    return frame_id


# ---------------------------------------------------------------------------
# Screens 03, 04, 05: Pantau Hijau / Kuning / Merah
# ---------------------------------------------------------------------------

def build_pantau_band(
    client: FigCraftClient,
    fonts: FontContext,
    frame_name: str,
    band_key: str,
    pm25_str: str,
    rh_str: str,
    durasi_str: str,
    pm10_str: str,
    spark_vals: list[float],
    extra_note: str,
    gx: float,
    gy: float,
) -> str:
    info = BAND_COPY[band_key]
    frame_id = make_frame(client, None, frame_name, gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)

    # Top row: active indicator + DATA SIMULASI
    draw_menu_button(client, frame_id, MARGIN, 47)
    circle(client, frame_id, 74, 62, 10, fill=TOKENS["aqua"], stroke=TOKENS["ink"], stroke_weight=1.4)
    text_node(client, fonts, frame_id, 90, 58, 144, "SHIFT BERJALAN", size=13, weight="extrabold")
    draw_simulasi_badge(client, fonts, frame_id, 240, 52)

    # Hero Band Block (1 band, 1 number, 1 action sentence)
    hero = make_frame(client, frame_id, f"hero-{band_key}", MARGIN, 96, CONTENT_W, 336, fill=info["color"], radius=RADIUS_CARD)
    # Subtle depth circles in soft white opacity (never another band color!)
    circle(client, hero, 210, -70, 210, fill=TOKENS["surface"], opacity=0.22)
    circle(client, hero, -60, 210, 160, fill=TOKENS["surface"], opacity=0.16)

    # Distinct band shape + word pill
    rect(client, hero, 20, 20, 134, 42, fill=TOKENS["surface"], radius=RADIUS_PILL)
    draw_band_icon(client, hero, band_key, 30, 29, size=24, fill=TOKENS["ink"], accent=info["color"])
    text_node(client, fonts, hero, 62, 31, 84, info["upper"], size=15, weight="extrabold")
    text_node(client, fonts, hero, 196, 32, 134, "Rata-rata 1 mnt", size=13, weight="semibold", align="right")

    # Giant PM2.5 number (72-96 px)
    text_node(client, fonts, hero, 20, 82, 236, pm25_str, size=84, weight="extrabold", line_height="100%", letter_spacing=-1.5)
    text_node(client, fonts, hero, 248, 128, 86, "µg/m³", size=18, weight="bold")

    # Band Title & Action Copy (from Design.md table, always ink!)
    text_node(client, fonts, hero, 20, 182, 310, info["title"], size=28, weight="extrabold", line_height="115%")
    rect(client, hero, 20, 248, 310, 68, fill=TOKENS["surface"], radius=18, opacity=0.45)
    text_node(client, fonts, hero, 34, 260, 282, info["action"], size=16, weight="bold", line_height="130%")

    # Telemetry Bento Row: RH + Durasi Shift
    rh_card = make_frame(client, frame_id, "bento-rh", MARGIN, 446, 169, 114, fill=TOKENS["surface"], radius=RADIUS_CARD, stroke=BORDER_SUBTLE, stroke_weight=1)
    text_node(client, fonts, rh_card, 16, 14, 102, "Kelembapan", size=13, weight="semibold", color=TOKENS["ink-muted"])
    circle(client, rh_card, 120, 12, 34, fill=TOKENS["mist"])
    draw_icon(client, rh_card, "droplet", 128, 20, size=18)
    text_node(client, fonts, rh_card, 16, 46, 136, f"RH {rh_str}", size=26, weight="extrabold")
    text_node(client, fonts, rh_card, 16, 84, 136, "Koreksi Barkjohn", size=13, color=TOKENS["ink-muted"])

    dur_card = make_frame(client, frame_id, "bento-durasi", MARGIN + 181, 446, 169, 114, fill=TOKENS["aqua"], radius=RADIUS_CARD)
    text_node(client, fonts, dur_card, 16, 14, 102, "Durasi Shift", size=13, weight="semibold")
    circle(client, dur_card, 120, 12, 34, fill=TOKENS["surface"])
    draw_icon(client, dur_card, "clock", 128, 20, size=18)
    text_node(client, fonts, dur_card, 16, 46, 136, durasi_str, size=26, weight="extrabold")
    text_node(client, fonts, dur_card, 16, 84, 136, extra_note, size=13, weight="semibold")

    # Mini 12-minute sparkline bento strip
    spark_card = make_frame(client, frame_id, "bento-tren", MARGIN, 572, CONTENT_W, 74, fill=TOKENS["surface"], radius=RADIUS_CARD, stroke=BORDER_SUBTLE, stroke_weight=1)
    text_node(client, fonts, spark_card, 16, 14, 180, "Tren 12 menit terakhir", size=13, weight="bold")
    text_node(client, fonts, spark_card, 16, 38, 180, f"PM10: {pm10_str} µg/m³", size=13, color=TOKENS["ink-muted"])
    draw_sparkline(client, spark_card, 208, 18, 122, 38, spark_vals, color=TOKENS["ink"])

    # Big glove-friendly Stop button
    draw_pill_button(client, fonts, frame_id, MARGIN, 662, CONTENT_W, 56, "Akhiri Shift", fill=TOKENS["brand-navy"], icon_kind="stop")
    draw_dock(client, fonts, frame_id, "Pantau")
    return frame_id


# ---------------------------------------------------------------------------
# Screen 06: Prompt cek masker
# ---------------------------------------------------------------------------

def build_06_prompt_masker(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(client, None, "06 Prompt cek masker", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["band-red"], radius=32)
    # Soft organic shapes strictly inside red band
    circle(client, frame_id, 210, -80, 260, fill=TOKENS["surface"], opacity=0.16)
    circle(client, frame_id, -100, 580, 220, fill=TOKENS["surface"], opacity=0.14)
    draw_status_bar(client, fonts, frame_id)

    # Top pills, aligned to the 20 px screen margin
    rect(client, frame_id, MARGIN, 56, 190, 30, fill=TOKENS["surface"], radius=RADIUS_PILL)
    text_node(client, fonts, frame_id, MARGIN, 62, 190, "BERHENTI TERDETEKSI", size=13, weight="bold", align="center")
    draw_simulasi_badge(client, fonts, frame_id, 240, 56)

    # Center mask emblem + octagon alert badge
    circle(client, frame_id, 141, 132, 108, fill=TOKENS["surface"], stroke=TOKENS["ink"], stroke_weight=2.2)
    draw_icon(client, frame_id, "mask", 167, 158, size=56, color=TOKENS["ink"])
    draw_band_icon(client, frame_id, "merah", 214, 124, size=44, fill=TOKENS["ink"], accent=TOKENS["surface"])

    # Band label pill, icon + text centred as one group
    rect(client, frame_id, 79, 266, 232, 36, fill=TOKENS["surface"], radius=RADIUS_PILL)
    draw_band_icon(client, frame_id, "merah", 95, 274, size=20, fill=TOKENS["ink"], accent=TOKENS["band-red"])
    text_node(client, fonts, frame_id, 122, 275, 176, "BAND MERAH • 68,4 µg/m³", size=13, weight="extrabold")

    # Main prompt headline (Design.md copy)
    text_node(client, fonts, frame_id, MARGIN, 320, CONTENT_W, "Cek maskermu", size=34, weight="extrabold", align="center", line_height="115%")

    # Action card: 24 px padding top and bottom, three equal columns
    card = make_frame(client, frame_id, "prompt-action-card", MARGIN, 384, CONTENT_W, 212, fill=TOKENS["surface"], radius=RADIUS_CARD)
    text_node(client, fonts, card, 22, 24, 306, "Rapatkan. Ganti jika lembap, kotor, atau sudah lama dipakai", size=20, weight="bold", align="center", line_height="130%")
    line_seg(client, card, 24, 96, 302, color=BORDER_SUBTLE, weight=1.2)
    for idx, label in enumerate(("Klip hidung\nrapat", "Celah pipi\ntertutup", "Ganti bila\nlembap")):
        col_x = 22 + idx * 102
        circle(client, card, col_x + 36, 116, 30, fill=CANVAS_ALT)
        draw_icon(client, card, "check", col_x + 43, 123, size=16)
        text_node(client, fonts, card, col_x, 154, 102, label, size=13, weight="semibold", align="center")

    text_node(client, fonts, frame_id, MARGIN, 620, CONTENT_W, "Muncul setelah berhenti ≥10 detik (<2 km/jam).\nKecepatan tidak disimpan.", size=13, weight="semibold", align="center", line_height="140%")

    # Single glove-friendly close button (F-23)
    rect(client, frame_id, MARGIN, 736, CONTENT_W, 72, fill=TOKENS["brand-navy"], radius=RADIUS_PILL, name="btn-tutup")
    text_node(client, fonts, frame_id, MARGIN, 760, CONTENT_W, "Tutup", size=18, weight="bold", color=TOKENS["surface"], align="center")
    return frame_id


# ---------------------------------------------------------------------------
# Screen 07: Ringkasan shift
# ---------------------------------------------------------------------------

PEAK_LAT, PEAK_LON = "-6.38214", "106.83176"  # example coordinates, simulated data
SUMMARY_H = 1248  # taller than the phone: the summary scrolls


def draw_peak_location(client: FigCraftClient, fonts: FontContext, parent: str, y: float, map_loaded: bool) -> None:
    """Where the highest 1-minute PM2.5 of the shift was recorded."""
    card = make_frame(client, parent, "card-lokasi-puncak", MARGIN, y, CONTENT_W, 406, fill=TOKENS["surface"],
                      radius=RADIUS_CARD, stroke=BORDER_SUBTLE, stroke_weight=1)
    circle(client, card, 20, 18, 42, fill=TOKENS["mist"])
    draw_icon(client, card, "pin", 31, 29, size=20)
    text_node(client, fonts, card, 74, 19, 250, "Lokasi puncak", size=16, weight="bold")
    text_node(client, fonts, card, 74, 41, 250, "68,4 µg/m³ pada 08:45", size=13, color=TOKENS["ink-muted"])
    for x, label, value in ((20, "Lintang", PEAK_LAT), (186, "Bujur", PEAK_LON)):
        text_node(client, fonts, card, x, 74, 140, label, size=13, color=TOKENS["ink-muted"])
        text_node(client, fonts, card, x, 92, 150, value, size=20, weight="extrabold")

    area = make_frame(client, card, "peta", 16, 128, 318, 164, fill=TOKENS["mist"], radius=RADIUS_CARD - 16)
    if map_loaded:
        # Stand-in drawing; the app shows the Google Maps Embed iframe here.
        rect(client, area, 0, 118, 318, 46, fill=TOKENS["aqua"])
        for rx, ry, rw, rh in ((0, 44, 318, 12), (0, 96, 318, 8), (74, 0, 12, 164), (224, 0, 8, 164), (140, 0, 6, 104)):
            rect(client, area, rx, ry, rw, rh, fill=TOKENS["surface"])
        circle(client, area, 143, 58, 32, fill=TOKENS["brand-navy"], stroke=TOKENS["surface"], stroke_weight=3)
        circle(client, area, 154, 69, 10, fill=TOKENS["surface"])
        rect(client, area, 12, 12, 112, 28, fill=TOKENS["surface"], radius=RADIUS_PILL)
        text_node(client, fonts, area, 12, 17, 112, "Contoh peta", size=13, weight="bold", align="center")
        text_node(client, fonts, card, 20, 308, 180, "Peta dari Google", size=13, color=TOKENS["ink-muted"])
        rect(client, card, 214, 298, 120, 36, fill=TOKENS["mist"], radius=RADIUS_PILL, name="btn-matikan-peta")
        text_node(client, fonts, card, 214, 307, 120, "Matikan peta", size=13, weight="bold", align="center")
    else:
        draw_icon(client, area, "pin", 147, 22, size=24)
        text_node(client, fonts, area, 0, 56, 318, "Peta belum dimuat", size=14, weight="bold", align="center")
        draw_pill_button(client, fonts, area, 64, 92, 190, 48, "Tampilkan peta", fill=TOKENS["surface"],
                         text_color=TOKENS["ink"], stroke=TOKENS["ink"], icon_kind=None)
        text_node(client, fonts, card, 20, 298, 310, "Memuat peta mengirim koordinat ini ke Google.\nPilihan Anda diingat.",
                  size=13, color=TOKENS["ink-muted"], line_height="130%")
    draw_pill_button(client, fonts, card, 16, 342, 318, 48,
                     "Buka di Maps", fill=TOKENS["brand-navy"], icon_kind=None)


def build_07_ringkasan(client: FigCraftClient, fonts: FontContext, gx: float, gy: float, map_loaded: bool = False) -> str:
    name = "07b Peta ringkasan" if map_loaded else "07 Ringkasan shift"
    frame_id = make_frame(client, None, name, gx, gy, FRAME_W, SUMMARY_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)

    # Header with back button + DATA SIMULASI
    circle(client, frame_id, 20, 50, 42, fill=TOKENS["surface"], stroke=BORDER_SUBTLE, stroke_weight=1)
    draw_icon(client, frame_id, "arrow_left", 31, 61, size=20)
    text_node(client, fonts, frame_id, 72, 56, 168, "Ringkasan Shift", size=21, weight="extrabold")
    draw_simulasi_badge(client, fonts, frame_id, 240, 56)

    text_node(client, fonts, frame_id, 20, 104, 214, "Kam, 3 Des • 07:15–09:20", size=14, weight="semibold", color=TOKENS["ink-muted"])
    rect(client, frame_id, 238, 100, 132, 28, fill=TOKENS["aqua"], radius=RADIUS_PILL)
    text_node(client, fonts, frame_id, 238, 105, 132, "Puncak 68,4 µg/m³", size=13, weight="bold", align="center")

    # Card 1: Grafik PM2.5 per waktu (reference UI:UX.jpg top-right chart inspiration)
    chart_card = make_frame(
        client,
        frame_id,
        "card-grafik-pm25",
        MARGIN,
        138,
        CONTENT_W,
        230,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    text_node(client, fonts, chart_card, 18, 16, 210, "Grafik PM2.5 per waktu", size=16, weight="bold")
    text_node(client, fonts, chart_card, 224, 18, 108, "µg/m³", size=13, color=TOKENS["ink-muted"], align="right")

    # Plot box (x=48..330, y=54..190)
    px0, py0, pw, ph = 48, 56, 282, 132
    # Threshold guides (55,5 and 15,5)
    for gy_off, glabel in ((28, "55,5"), (98, "15,5")):
        for dx in range(0, pw, 10):
            rect(client, chart_card, px0 + dx, py0 + gy_off, 5, 1.2, fill=BORDER_SUBTLE, radius=0.5)
        text_node(client, fonts, chart_card, 8, py0 + gy_off - 10, 36, glabel, size=13, color=TOKENS["ink-muted"])

    # Peak highlight striped zone (lavender, not band color decoration)
    hx = px0 + 148
    hw = 54
    rect(client, chart_card, hx, py0, hw, ph, fill=AQUA_SOFT, radius=10, opacity=0.85)
    for sx in range(hx + 8, hx + hw, 10):
        rect(client, chart_card, sx, py0 + 6, 1.5, ph - 12, fill=TOKENS["aqua"], radius=1, opacity=0.8)

    # Curve points
    pm_pts = [
        (0, 108),
        (32, 102),
        (64, 88),
        (96, 68),
        (128, 74),
        (160, 22),
        (182, 14),
        (214, 52),
        (246, 84),
        (280, 96),
    ]
    vector_points(client, chart_card, px0, py0, pm_pts, stroke=TOKENS["ink"], stroke_weight=2.6, name="pm25-line-chart")

    # Peak dot & callout label
    peak_x = px0 + 182
    peak_y = py0 + 14
    rect(client, chart_card, peak_x - 0.6, peak_y, 1.2, ph - 14, fill=TOKENS["ink"], opacity=0.45)
    circle(client, chart_card, peak_x - 5, peak_y - 5, 10, fill=TOKENS["ink"], stroke=TOKENS["surface"], stroke_weight=2)
    rect(client, chart_card, peak_x - 24, peak_y - 28, 50, 22, fill=TOKENS["brand-navy"], radius=RADIUS_PILL)
    text_node(client, fonts, chart_card, peak_x - 24, peak_y - 25, 50, "68,4", size=13, weight="bold", color=TOKENS["surface"], align="center")

    # X axis time labels
    for idx, tlabel in enumerate(("07:15", "07:45", "08:15", "08:45", "09:15")):
        text_node(client, fonts, chart_card, px0 + idx * 60 - 8, 198, 48, tlabel, size=13, color=TOKENS["ink-muted"])

    draw_peak_location(client, fonts, frame_id, 380, map_loaded)

    # Card 2: Durasi per band
    dur_card = make_frame(
        client,
        frame_id,
        "card-durasi-band",
        MARGIN,
        798,
        CONTENT_W,
        134,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    text_node(client, fonts, dur_card, 18, 16, 190, "Durasi per band", size=16, weight="bold")
    text_node(client, fonts, dur_card, 210, 18, 122, "Total 125 menit", size=13, color=TOKENS["ink-muted"], align="right")

    # Segmented proportional bar (78m / 32m / 15m of 314px)
    rect(client, dur_card, 18, 48, 194, 18, fill=TOKENS["band-green"], radius=[9, 0, 0, 9])
    rect(client, dur_card, 214, 48, 80, 18, fill=TOKENS["band-yellow"], radius=0)
    rect(client, dur_card, 296, 48, 36, 18, fill=TOKENS["band-red"], radius=[0, 9, 9, 0])

    for idx, (bkey, mins) in enumerate((("hijau", "78 mnt"), ("kuning", "32 mnt"), ("merah", "15 mnt"))):
        bx = 18 + idx * 108
        info = BAND_COPY[bkey]
        draw_band_icon(client, dur_card, bkey, bx, 84, size=18, fill=TOKENS["ink"], accent=info["color"])
        text_node(client, fonts, dur_card, bx + 24, 78, 82, info["name"], size=13, weight="bold")
        text_node(client, fonts, dur_card, bx + 24, 98, 82, mins, size=14, weight="extrabold")

    # Card 3: Hotspot rute (±200 m)
    hot_card = make_frame(client, frame_id, "card-hotspot", MARGIN, 944, CONTENT_W, 124, fill=TOKENS["mist"], radius=RADIUS_CARD)
    circle(client, hot_card, 16, 16, 42, fill=TOKENS["surface"])
    draw_icon(client, hot_card, "pin", 27, 27, size=20)
    text_node(client, fonts, hot_card, 68, 16, 200, "Hotspot rute (±200 m)", size=14, weight="bold")
    text_node(client, fonts, hot_card, 68, 38, 266, "Area A • 6.38S, 106.83E", size=16, weight="extrabold")
    rect(client, hot_card, 16, 74, 318, 34, fill=TOKENS["surface"], radius=RADIUS_PILL)
    draw_band_icon(client, hot_card, "merah", 26, 82, size=18, fill=TOKENS["ink"], accent=TOKENS["band-red"])
    text_node(client, fonts, hot_card, 50, 82, 274, "Rata-rata 58,2 µg/m³ • 14 mnt Merah", size=13, weight="bold")

    # Bottom action buttons
    draw_pill_button(client, fonts, frame_id, MARGIN, 1084, 218, 56, "Bagikan", fill=TOKENS["brand-navy"])
    draw_pill_button(
        client,
        fonts,
        frame_id,
        248,
        1084,
        122,
        56,
        "Selesai",
        fill=TOKENS["surface"],
        text_color=TOKENS["ink"],
        stroke=TOKENS["ink"],
        icon_kind=None,
    )
    draw_dock(client, fonts, frame_id, "Riwayat", y=1158)
    return frame_id


# ---------------------------------------------------------------------------
# Screen 08: Riwayat
# ---------------------------------------------------------------------------

def build_08_riwayat(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(client, None, "08 Riwayat", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)

    draw_menu_button(client, frame_id, MARGIN, 47)
    text_node(client, fonts, frame_id, 76, 54, 158, "Riwayat Shift", size=22, weight="extrabold")
    draw_simulasi_badge(client, fonts, frame_id, 240, 54)

    # Weekly Summary Banner
    summary = make_frame(client, frame_id, "riwayat-summary", MARGIN, 100, CONTENT_W, 88, fill=TOKENS["aqua"], radius=RADIUS_CARD)
    circle(client, summary, 254, -24, 130, fill=TOKENS["mist"], opacity=0.55)
    text_node(client, fonts, summary, 18, 12, 200, "7 hari terakhir • Lokal HP", size=13, weight="bold")
    text_node(client, fonts, summary, 18, 31, 220, "6 Shift • 9j 40m", size=24, weight="extrabold")
    text_node(client, fonts, summary, 18, 63, 220, "Tersimpan di IndexedDB", size=13, weight="medium")

    # Mini weekly band bar inside summary
    rect(client, summary, 232, 34, 56, 14, fill=TOKENS["band-green"], radius=[7, 0, 0, 7])
    rect(client, summary, 290, 34, 28, 14, fill=TOKENS["band-yellow"], radius=0)
    rect(client, summary, 320, 34, 14, 14, fill=TOKENS["band-red"], radius=[0, 7, 7, 0])
    text_node(client, fonts, summary, 232, 54, 102, "Proporsi band", size=13, weight="semibold")

    # 3 Shift Cards
    shifts = [
        {
            "when": "Hari ini • 07:15–09:20",
            "dur": "2j 05m",
            "band": "merah",
            "peak": "Puncak Merah • 68,4 µg/m³",
            "coords": (PEAK_LAT + ", " + PEAK_LON),
            "status": "Belum dibagikan",
            "segs": (190, 82, 42),
        },
        {
            "when": "Kemarin • 16:30–18:10",
            "dur": "1j 40m",
            "band": "kuning",
            "peak": "Puncak Kuning • 38,6 µg/m³",
            "coords": "-6.37105, 106.84012",
            "status": "Sudah dibagikan",
            "segs": (210, 104, 0),
        },
        {
            "when": "1 Des • 06:10–07:45",
            "dur": "1j 35m",
            "band": "hijau",
            "peak": "Dominan Hijau • 12,4 µg/m³",
            "coords": None,
            "status": "Lokal saja",
            "segs": (280, 34, 0),
        },
    ]

    for idx, sh in enumerate(shifts):
        sy = 200 + idx * 172
        card = make_frame(
            client,
            frame_id,
            f"shift-card-{idx+1}",
            MARGIN,
            sy,
            CONTENT_W,
            164,
            fill=TOKENS["surface"],
            radius=RADIUS_CARD,
            stroke=BORDER_SUBTLE,
            stroke_weight=1,
        )
        text_node(client, fonts, card, 16, 14, 210, sh["when"], size=15, weight="bold")
        rect(client, card, 232, 12, 68, 26, fill=TOKENS["mist"], radius=RADIUS_PILL)
        text_node(client, fonts, card, 232, 16, 68, sh["dur"], size=13, weight="bold", align="center")
        draw_icon(client, card, "trash", 312, 15, size=18, color=TOKENS["ink-muted"])

        info = BAND_COPY[sh["band"]]
        rect(client, card, 16, 48, 256, 34, fill=info["color"], radius=RADIUS_PILL)
        draw_band_icon(client, card, sh["band"], 26, 56, size=18, fill=TOKENS["ink"], accent=info["color"])
        text_node(client, fonts, card, 52, 56, 210, sh["peak"], size=13, weight="extrabold")

        # Band proportion bar
        g_w, y_w, r_w = sh["segs"]
        bx = 16
        if g_w:
            rect(client, card, bx, 94, g_w, 10, fill=TOKENS["band-green"], radius=5)
            bx += g_w + 3
        if y_w:
            rect(client, card, bx, 94, y_w, 10, fill=TOKENS["band-yellow"], radius=5)
            bx += y_w + 3
        if r_w:
            rect(client, card, bx, 94, r_w, 10, fill=TOKENS["band-red"], radius=5)

        draw_icon(client, card, "pin", 16, 115, size=16)
        text_node(client, fonts, card, 38, 115, 170, sh["coords"] or "Lokasi tidak direkam", size=13, weight="bold")
        text_node(client, fonts, card, 38, 133, 170, sh["status"], size=13, color=TOKENS["ink-muted"])
        if sh["coords"]:
            rect(client, card, 220, 114, 114, 34, fill=TOKENS["mist"], radius=RADIUS_PILL, name=f"btn-lokasi-{idx+1}")
            text_node(client, fonts, card, 220, 122, 114, "Lihat lokasi", size=13, weight="bold", align="center")

    text_node(client, fonts, frame_id, 20, 718, 350, "Ketuk shift untuk ringkasan & hotspot rute", size=13, color=TOKENS["ink-muted"], align="center")
    draw_dock(client, fonts, frame_id, "Riwayat")
    return frame_id


# ---------------------------------------------------------------------------
# Screen 09a: Komunitas: belum login
# ---------------------------------------------------------------------------

def build_09a_komunitas_belum_login(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(client, None, "09a Komunitas: belum login", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)

    draw_menu_button(client, frame_id, MARGIN, 47)
    text_node(client, fonts, frame_id, 76, 54, 158, "Komunitas", size=22, weight="extrabold")
    draw_simulasi_badge(client, fonts, frame_id, 240, 54)

    # Card 1: Optional login reassurance + Google sign-in button (>=48 px)
    c1 = make_frame(client, frame_id, "komunitas-login-opsional", MARGIN, 100, CONTENT_W, 224, fill=TOKENS["aqua"], radius=RADIUS_CARD)
    circle(client, c1, 246, -28, 136, fill=TOKENS["mist"], opacity=0.5)
    circle(client, c1, 16, 16, 40, fill=TOKENS["surface"])
    draw_icon(client, c1, "community", 26, 26, size=20)
    rect(client, c1, 218, 22, 116, 28, fill=TOKENS["surface"], radius=RADIUS_PILL)
    text_node(client, fonts, c1, 218, 27, 116, "Login opsional", size=13, weight="bold", align="center")

    text_node(client, fonts, c1, 16, 64, 318, "Pantau tetap jalan tanpa akun", size=19, weight="extrabold", line_height="115%")
    text_node(
        client,
        fonts,
        c1,
        16,
        92,
        318,
        "Login hanya untuk kirim ringkasan ke basecamp. Monitor, riwayat lokal, dan cek masker tetap jalan tanpa akun.",
        size=13.5,
        weight="medium",
        line_height="135%",
    )

    # Google Sign-In pill button (50px height >=48 px)
    rect(client, c1, 16, 158, 318, 50, fill=TOKENS["brand-navy"], radius=RADIUS_PILL, name="btn-masuk-google")
    circle(client, c1, 24, 166, 34, fill=TOKENS["surface"])
    text_node(client, fonts, c1, 24, 173, 34, "G", size=16, weight="extrabold", align="center", line_height="115%")
    text_node(
        client,
        fonts,
        c1,
        64,
        173,
        236,
        "Masuk dengan Google",
        size=15,
        weight="bold",
        color=TOKENS["surface"],
        align="center",
        line_height="120%",
    )

    text_node(client, fonts, frame_id, MARGIN, 338, CONTENT_W, "Setelah login, pilih peran Anda:", size=14, weight="bold", color=TOKENS["ink-muted"])

    # Card 2: Join with invite code (Anggota)
    c2 = make_frame(
        client,
        frame_id,
        "komunitas-gabung-kode",
        MARGIN,
        366,
        CONTENT_W,
        156,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    text_node(client, fonts, c2, 16, 16, 236, "Gabung dengan kode undangan", size=15, weight="extrabold", line_height="120%")
    rect(client, c2, 258, 14, 76, 28, fill=CANVAS_ALT, radius=RADIUS_PILL)
    text_node(client, fonts, c2, 258, 19, 76, "Anggota", size=13, weight="bold", align="center")
    text_node(
        client,
        fonts,
        c2,
        16,
        44,
        318,
        "Masukkan kode dari koordinator untuk kirim ringkasan ±1 km.",
        size=13,
        color=TOKENS["ink-muted"],
        line_height="130%",
    )
    rect(client, c2, 16, 90, 206, 48, fill=TOKENS["canvas"], radius=14, stroke=BORDER_SUBTLE, stroke_weight=1.2)
    text_node(client, fonts, c2, 28, 104, 182, "Contoh: BC-CONTOH-01", size=14, weight="semibold", color=TOKENS["ink-muted"], line_height="120%")
    rect(client, c2, 230, 90, 104, 48, fill=TOKENS["brand-navy"], radius=RADIUS_PILL, name="btn-gabung-kode")
    text_node(client, fonts, c2, 230, 104, 104, "Gabung", size=14, weight="bold", color=TOKENS["surface"], align="center", line_height="120%")

    # Card 3: Create new basecamp (Koordinator)
    c3 = make_frame(client, frame_id, "komunitas-buat-basecamp", MARGIN, 536, CONTENT_W, 190, fill=TOKENS["mist"], radius=RADIUS_CARD)
    text_node(client, fonts, c3, 16, 16, 206, "Buat basecamp baru", size=16, weight="extrabold", line_height="120%")
    rect(client, c3, 226, 14, 108, 28, fill=TOKENS["surface"], radius=RADIUS_PILL)
    text_node(client, fonts, c3, 226, 19, 108, "Koordinator", size=13, weight="bold", align="center")
    text_node(
        client,
        fonts,
        c3,
        16,
        48,
        318,
        "Jadi koordinator komunitas. Buat kode undangan dan lihat heatmap agregat area (±1 km, ≥3 rider).",
        size=13.5,
        weight="medium",
        line_height="130%",
    )
    draw_pill_button(client, fonts, c3, 16, 118, 318, 52, "Buat Basecamp Baru", fill=TOKENS["brand-navy"])

    draw_dock(client, fonts, frame_id, "Komunitas")
    return frame_id


# ---------------------------------------------------------------------------
# Screen 09: Bagikan
# ---------------------------------------------------------------------------

def build_09_bagikan(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(client, None, "09 Bagikan", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)

    circle(client, frame_id, 20, 50, 42, fill=TOKENS["surface"], stroke=BORDER_SUBTLE, stroke_weight=1)
    draw_icon(client, frame_id, "arrow_left", 31, 61, size=20)
    text_node(client, fonts, frame_id, 72, 56, 168, "Bagikan Data", size=21, weight="extrabold")
    draw_simulasi_badge(client, fonts, frame_id, 240, 56)

    # Card 1: Google Login + Basecamp Code
    bc_card = make_frame(client, frame_id, "bagikan-basecamp", MARGIN, 108, CONTENT_W, 148, fill=TOKENS["aqua"], radius=RADIUS_CARD)
    circle(client, bc_card, 16, 16, 38, fill=TOKENS["surface"])
    text_node(client, fonts, bc_card, 16, 24, 38, "G", size=18, weight="extrabold", align="center")
    text_node(client, fonts, bc_card, 64, 15, 178, "Login Google (opsional)", size=14, weight="bold")
    text_node(client, fonts, bc_card, 64, 35, 178, "budi@example.com", size=13)
    rect(client, bc_card, 244, 18, 90, 28, fill=TOKENS["surface"], radius=RADIUS_PILL)
    text_node(client, fonts, bc_card, 244, 23, 90, "Terhubung", size=13, weight="bold", align="center")

    line_seg(client, bc_card, 16, 66, 318, color=TOKENS["ink"], weight=1, opacity=0.15)
    text_node(client, fonts, bc_card, 16, 76, 150, "Kode Basecamp", size=13, weight="bold")
    rect(client, bc_card, 16, 98, 200, 38, fill=TOKENS["surface"], radius=14)
    text_node(client, fonts, bc_card, 28, 108, 176, "BC-CONTOH-01", size=15, weight="extrabold")
    rect(client, bc_card, 224, 98, 110, 38, fill=TOKENS["brand-navy"], radius=RADIUS_PILL)
    text_node(client, fonts, bc_card, 224, 108, 110, "Anggota ✓", size=13, weight="bold", color=TOKENS["surface"], align="center")

    # Card 2: Exact Payload Preview (F-32, F-33)
    prev = make_frame(
        client,
        frame_id,
        "bagikan-pratinjau",
        MARGIN,
        268,
        CONTENT_W,
        268,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=TOKENS["ink"],
        stroke_weight=1.4,
    )
    text_node(client, fonts, prev, 16, 14, 230, "Pratinjau persis data dikirim", size=16, weight="extrabold")
    text_node(client, fonts, prev, 248, 16, 86, "3 baris", size=13, weight="bold", color=TOKENS["ink-muted"], align="right")

    text_node(client, fonts, prev, 18, 44, 64, "Tgl", size=13, weight="bold", color=TOKENS["ink-muted"])
    text_node(client, fonts, prev, 82, 44, 58, "WIB", size=13, weight="bold", color=TOKENS["ink-muted"])
    text_node(client, fonts, prev, 140, 44, 110, "Sel ±1 km", size=13, weight="bold", color=TOKENS["ink-muted"])
    text_node(client, fonts, prev, 250, 44, 84, "Band", size=13, weight="bold", color=TOKENS["ink-muted"])

    rows = [
        ("03/12", "07:00", "6.37S,106.83E", "hijau"),
        ("03/12", "08:00", "6.38S,106.83E", "merah"),
        ("03/12", "09:00", "6.37S,106.84E", "kuning"),
    ]
    for idx, (tgl, jam, cell, bkey) in enumerate(rows):
        ry = 70 + idx * 48
        info = BAND_COPY[bkey]
        rect(client, prev, 14, ry, 322, 40, fill=TOKENS["canvas"], radius=12)
        text_node(client, fonts, prev, 20, ry + 11, 56, tgl, size=13, weight="semibold")
        text_node(client, fonts, prev, 78, ry + 11, 56, jam, size=13, weight="semibold")
        text_node(client, fonts, prev, 134, ry + 11, 112, cell, size=13, weight="medium")
        rect(client, prev, 246, ry + 6, 84, 28, fill=info["color"], radius=RADIUS_PILL)
        draw_band_icon(client, prev, bkey, 253, ry + 12, size=16, fill=TOKENS["ink"], accent=info["color"])
        text_node(client, fonts, prev, 273, ry + 11, 54, info["name"], size=13, weight="bold")

    text_node(
        client,
        fonts,
        prev,
        16,
        220,
        318,
        "Tanpa nama, rute GPS, nilai mentah, atau menit tanpa lokasi.",
        size=13,
        color=TOKENS["ink-muted"],
    )

    # Card 3: Consent checkbox (pseudonymous disclosure)
    consent = make_frame(client, frame_id, "bagikan-setuju", MARGIN, 548, CONTENT_W, 98, fill=TOKENS["mist"], radius=RADIUS_CARD)
    rect(client, consent, 16, 18, 28, 28, fill=TOKENS["brand-navy"], radius=8)
    draw_icon(client, consent, "check", 21, 23, size=18, color=TOKENS["surface"])
    text_node(
        client,
        fonts,
        consent,
        56,
        14,
        278,
        "Saya setuju kirim data di atas. Tag pseudonim dipakai agar kontribusi dapat ditarik kapan saja.",
        size=13,
        weight="semibold",
        line_height="130%",
    )

    draw_pill_button(client, fonts, frame_id, MARGIN, 662, CONTENT_W, 56, "Setuju & Kirim (3 Baris)", fill=TOKENS["brand-navy"])
    draw_dock(client, fonts, frame_id, "Komunitas")
    return frame_id


# ---------------------------------------------------------------------------
# Screen 10: Koordinator
# ---------------------------------------------------------------------------

def build_10_koordinator(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(client, None, "10 Koordinator", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)

    draw_menu_button(client, frame_id, MARGIN, 47)
    text_node(client, fonts, frame_id, 76, 54, 158, "Koordinator", size=22, weight="extrabold")
    draw_simulasi_badge(client, fonts, frame_id, 240, 52)

    # Basecamp pill
    rect(client, frame_id, MARGIN, 96, CONTENT_W, 44, fill=TOKENS["aqua"], radius=RADIUS_PILL)
    draw_icon(client, frame_id, "community", 34, 108, size=20)
    text_node(client, fonts, frame_id, 62, 109, 288, "Basecamp Contoh • Kode BC-CONTOH-01", size=14, weight="bold")

    # Heatmap card (jam x band, drawn from shapes)
    hm = make_frame(
        client,
        frame_id,
        "card-heatmap",
        MARGIN,
        152,
        CONTENT_W,
        292,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    text_node(client, fonts, hm, 16, 14, 200, "Heatmap Jam × Band", size=16, weight="extrabold")
    text_node(client, fonts, hm, 206, 16, 128, "Ambang ≥3 rider", size=13, color=TOKENS["ink-muted"], align="right")

    hours = ("06", "07", "08", "09", "10", "11")
    for c_idx, hr in enumerate(hours):
        text_node(client, fonts, hm, 96 + c_idx * 40, 44, 34, hr, size=13, weight="bold", color=TOKENS["ink-muted"], align="center")

    # Matrix cells: None (<3 contributors -> "data belum cukup"), or ("hijau"|"kuning"|"merah", label)
    matrix = [
        ("Area A", [("hijau", "H"), ("kuning", "K"), ("merah", "M"), ("merah", "M"), ("kuning", "K"), ("hijau", "H")]),
        ("Area B", [("hijau", "H"), ("kuning", "K"), ("kuning", "K"), ("merah", "M"), ("kuning", "K"), None]),
        ("Area C", [("hijau", "H"), ("hijau", "H"), ("kuning", "K"), ("kuning", "K"), None, None]),
        ("Area D", [None, ("hijau", "H"), None, None, None, None]),
    ]

    for r_idx, (area_name, cells) in enumerate(matrix):
        ry = 68 + r_idx * 42
        text_node(client, fonts, hm, 14, ry + 8, 78, area_name, size=13, weight="bold")
        for c_idx, cell in enumerate(cells):
            cx = 96 + c_idx * 40
            if cell is None:
                rect(
                    client,
                    hm,
                    cx,
                    ry,
                    34,
                    34,
                    fill=TOKENS["canvas"],
                    radius=10,
                    stroke=TOKENS["ink-muted"],
                    stroke_weight=1.2,
                    dashes=[3, 3],
                )
                text_node(client, fonts, hm, cx, ry + 8, 34, "—", size=13, color=TOKENS["ink-muted"], align="center")
            else:
                bkey, ch = cell
                rect(client, hm, cx, ry, 34, 34, fill=BAND_COPY[bkey]["color"], radius=10)
                text_node(client, fonts, hm, cx, ry + 8, 34, ch, size=14, weight="extrabold", align="center")

    # Legend including "<3: data belum cukup"
    line_seg(client, hm, 16, 240, 318, color=BORDER_SUBTLE, weight=1)
    lx = 16
    for bkey in ("hijau", "kuning", "merah"):
        draw_band_icon(client, hm, bkey, lx, 254, size=16, fill=TOKENS["ink"], accent=BAND_COPY[bkey]["color"])
        text_node(client, fonts, hm, lx + 20, 253, 52, BAND_COPY[bkey]["name"], size=13, weight="semibold")
        lx += 74
    rect(client, hm, 238, 254, 16, 16, fill=TOKENS["canvas"], radius=4, stroke=TOKENS["ink-muted"], stroke_weight=1, dashes=[2, 2])
    text_node(client, fonts, hm, 258, 253, 82, "<3 kurang", size=13, color=TOKENS["ink-muted"])

    # Area list below heatmap
    text_node(client, fonts, frame_id, 20, 456, 220, "Area (±1 km) • Agregat", size=16, weight="bold")
    text_node(client, fonts, frame_id, 234, 458, 136, "Tanpa data individu", size=13, color=TOKENS["ink-muted"], align="right")

    areas = [
        ("Area A • 6.38S,106.83E", "6 kontributor", "merah", "Merah", TOKENS["surface"]),
        ("Area B • 6.37S,106.84E", "4 kontributor", "kuning", "Kuning", TOKENS["surface"]),
        ("Area D • 6.36S,106.81E", "2 kontributor (privasi)", None, "Data belum cukup", TOKENS["mist"]),
    ]
    for idx, (aname, sub, bkey, pill_txt, card_bg) in enumerate(areas):
        ay = 486 + idx * 82
        ac = make_frame(
            client,
            frame_id,
            f"area-row-{idx+1}",
            MARGIN,
            ay,
            CONTENT_W,
            72,
            fill=card_bg,
            radius=RADIUS_CARD,
            stroke=BORDER_SUBTLE if card_bg == TOKENS["surface"] else None,
            stroke_weight=1,
        )
        text_node(client, fonts, ac, 16, 15, 174, aname, size=14, weight="bold")
        text_node(client, fonts, ac, 16, 39, 174, sub, size=13, color=TOKENS["ink"] if card_bg != TOKENS["surface"] else TOKENS["ink-muted"])
        if bkey:
            info = BAND_COPY[bkey]
            rect(client, ac, 220, 20, 114, 32, fill=info["color"], radius=RADIUS_PILL)
            draw_band_icon(client, ac, bkey, 230, 27, size=18, fill=TOKENS["ink"], accent=info["color"])
            text_node(client, fonts, ac, 254, 27, 74, pill_txt, size=13, weight="extrabold")
        else:
            rect(client, ac, 196, 20, 138, 32, fill=TOKENS["surface"], radius=RADIUS_PILL, stroke=TOKENS["ink"], stroke_weight=1, dashes=[4, 3])
            text_node(client, fonts, ac, 196, 27, 138, pill_txt, size=13, weight="bold", align="center")

    draw_dock(client, fonts, frame_id, "Komunitas")
    return frame_id


# ---------------------------------------------------------------------------
# Screen 11: Pengaturan
# ---------------------------------------------------------------------------

def build_11_pengaturan(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    frame_id = make_frame(client, None, "11 Pengaturan", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)

    draw_menu_button(client, frame_id, MARGIN, 47)
    text_node(client, fonts, frame_id, 76, 54, 158, "Pengaturan", size=22, weight="extrabold")
    rect(client, frame_id, 240, 52, 130, 30, fill=TOKENS["mist"], radius=RADIUS_PILL)
    text_node(client, fonts, frame_id, 240, 58, 130, "PWA Offline v3", size=13, weight="bold", align="center")

    # Card 1: Sumber data (Simulasi / Web Bluetooth)
    src = make_frame(client, frame_id, "set-sumber-data", MARGIN, 94, CONTENT_W, 124, fill=TOKENS["aqua"], radius=RADIUS_CARD)
    text_node(client, fonts, src, 16, 12, 210, "Sumber Data", size=16, weight="extrabold")
    text_node(client, fonts, src, 230, 14, 104, "1 Hz feed", size=13, weight="semibold", align="right")
    rect(client, src, 16, 38, 318, 48, fill=TOKENS["surface"], radius=RADIUS_PILL)
    rect(client, src, 21, 43, 152, 38, fill=TOKENS["brand-navy"], radius=RADIUS_PILL)
    text_node(client, fonts, src, 21, 52, 152, "Simulasi", size=14, weight="bold", color=TOKENS["surface"], align="center")
    text_node(client, fonts, src, 178, 52, 150, "Bluetooth (Final)", size=14, weight="semibold", color=TOKENS["ink-muted"], align="center")
    text_node(client, fonts, src, 16, 96, 318, "Layar data menampilkan label DATA SIMULASI.", size=13, weight="medium")

    # Card 2: Izin lokasi & Privasi
    perm = make_frame(
        client,
        frame_id,
        "set-izin-privasi",
        MARGIN,
        228,
        CONTENT_W,
        136,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    circle(client, perm, 16, 14, 38, fill=TOKENS["mist"])
    draw_icon(client, perm, "pin", 25, 23, size=20)
    text_node(client, fonts, perm, 66, 13, 180, "Izin Lokasi", size=15, weight="bold")
    text_node(client, fonts, perm, 66, 35, 180, "Aktif • Bisa dicabut", size=13, color=TOKENS["ink-muted"])
    # Toggle ON
    rect(client, perm, 276, 17, 58, 32, fill=TOKENS["brand-navy"], radius=RADIUS_PILL)
    circle(client, perm, 306, 21, 24, fill=TOKENS["surface"])

    line_seg(client, perm, 16, 66, 318, color=BORDER_SUBTLE, weight=1)
    circle(client, perm, 16, 80, 38, fill=AQUA_SOFT)
    draw_icon(client, perm, "shield", 25, 89, size=20)
    text_node(client, fonts, perm, 66, 78, 224, "Privasi & Keamanan", size=15, weight="bold")
    text_node(client, fonts, perm, 66, 100, 232, "Tanpa pelacak atau peta pihak ke-3", size=13, color=TOKENS["ink-muted"])
    draw_icon(client, perm, "arrow_right", 312, 90, size=18)

    # Card 3: Akun Google, tarik persetujuan, & Hapus akun (>=48 px touch target)
    acc = make_frame(client, frame_id, "set-akun", MARGIN, 374, CONTENT_W, 202, fill=TOKENS["mist"], radius=RADIUS_CARD)
    text_node(client, fonts, acc, 16, 14, 210, "Akun Google (Opsional)", size=15, weight="bold")
    text_node(client, fonts, acc, 16, 35, 210, "budi@example.com", size=13, weight="medium")
    rect(client, acc, 246, 16, 88, 36, fill=TOKENS["surface"], radius=RADIUS_PILL)
    text_node(client, fonts, acc, 246, 25, 88, "Keluar", size=13, weight="bold", align="center")

    line_seg(client, acc, 16, 64, 318, color=TOKENS["ink"], weight=1, opacity=0.15)
    text_node(client, fonts, acc, 16, 74, 286, "Tarik persetujuan komunitas", size=15, weight="bold")
    text_node(client, fonts, acc, 16, 97, 286, "Hapus kontribusi pseudonim Anda di server", size=13)
    draw_icon(client, acc, "arrow_right", 312, 86, size=18)

    line_seg(client, acc, 16, 128, 318, color=TOKENS["ink"], weight=1, opacity=0.15)
    rect(
        client,
        acc,
        16,
        138,
        318,
        48,
        fill=TOKENS["surface"],
        radius=RADIUS_PILL,
        stroke=TOKENS["ink"],
        stroke_weight=1.4,
        name="btn-hapus-akun",
    )
    draw_icon(client, acc, "trash", 121, 153, size=18, color=TOKENS["ink"])
    text_node(client, fonts, acc, 147, 152, 110, "Hapus akun", size=14, weight="bold", color=TOKENS["ink"], line_height="120%")

    # Card 4: Hapus data lokal (strictly ink, NEVER band-red!)
    wipe = make_frame(
        client,
        frame_id,
        "set-hapus-data",
        MARGIN,
        586,
        CONTENT_W,
        148,
        fill=TOKENS["surface"],
        radius=RADIUS_CARD,
        stroke=BORDER_SUBTLE,
        stroke_weight=1,
    )
    text_node(client, fonts, wipe, 16, 14, 200, "Data Lokal (IndexedDB)", size=15, weight="bold")
    text_node(client, fonts, wipe, 216, 16, 118, "6 shift tersimpan", size=13, color=TOKENS["ink-muted"], align="right")
    text_node(client, fonts, wipe, 16, 40, 318, "Hapus satu shift di Riwayat atau bersihkan seluruh data di HP ini.", size=13, color=TOKENS["ink-muted"])
    draw_pill_button(
        client,
        fonts,
        wipe,
        16,
        86,
        318,
        48,
        "Hapus Semua Data Lokal",
        fill=TOKENS["canvas"],
        text_color=TOKENS["ink"],
        stroke=TOKENS["ink"],
        icon_kind=None,
    )

    draw_dock(client, fonts, frame_id, "Pengaturan")
    return frame_id


# ---------------------------------------------------------------------------
# Main orchestrator
# ---------------------------------------------------------------------------

MENU_ITEMS = [("Pantau", "radar"), ("Riwayat", "history"), ("Komunitas", "community"),
              ("Koordinator", "community"), ("Pengaturan", "settings")]


def build_welcome(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    """Splash. The app wipes this logo block in from left to right (see Design.md)."""
    frame_id = make_frame(client, None, "00w Welcome", gx, gy, FRAME_W, FRAME_H, fill=TOKENS["canvas"], radius=32)
    draw_status_bar(client, fonts, frame_id)
    place_logo(client, frame_id, 99.7, 250, 220)
    text_node(client, fonts, frame_id, MARGIN, 494, CONTENT_W, "BreathSafe", size=34, weight="extrabold", color=TOKENS["brand-navy"], align="center")
    text_node(client, fonts, frame_id, MARGIN, 540, CONTENT_W, "Pantau PM2.5 selama shift", size=15, weight="medium", color=TOKENS["ink-muted"], align="center")
    return frame_id


def build_12_menu(client: FigCraftClient, fonts: FontContext, gx: float, gy: float) -> str:
    """Side menu drawn open over the standby screen."""
    frame_id = build_02_standby(client, fonts, gx, gy)
    apply_concentric_radius(client, frame_id)
    client.execute("node.set", {"id": frame_id, "name": "12 Menu geser"})
    rect(client, frame_id, 0, 0, FRAME_W, FRAME_H, fill=TOKENS["ink"], opacity=0.55, name="scrim")
    panel = make_frame(client, frame_id, "menu-drawer", 0, 0, 300, FRAME_H, fill=TOKENS["surface"], radius=[0, 32, 32, 0])
    place_logo(client, panel, 24, 60, 56)
    text_node(client, fonts, panel, 84, 74, 190, "BreathSafe", size=22, weight="extrabold", color=TOKENS["brand-navy"])
    line_seg(client, panel, 24, 140, 252, color=BORDER_SUBTLE, weight=1.2)
    for index, (label, icon) in enumerate(MENU_ITEMS):
        y = 160 + index * 60
        active = label == "Pantau"
        rect(client, panel, 16, y, 268, 52, fill=TOKENS["aqua"] if active else TOKENS["surface"], radius=RADIUS_PILL, name=f"btn-nav-{label}")
        draw_icon(client, panel, icon, 36, y + 16, size=20)
        text_node(client, fonts, panel, 68, y + 16, 200, label, size=16, weight="bold" if active else "medium")
    text_node(client, fonts, panel, 24, 640, 252, "Tampilan", size=14, weight="bold")
    rect(client, panel, 16, 666, 268, 56, fill=TOKENS["mist"], radius=RADIUS_PILL)
    for index, label in enumerate(("Terang", "Gelap")):
        x = 20 + index * 130
        active = (label == "Gelap") == IS_DARK
        if active:
            rect(client, panel, x, 670, 130, 48, fill=TOKENS["brand-navy"], radius=RADIUS_PILL, name=f"btn-tema-{label}")
        else:
            rect(client, panel, x, 670, 130, 48, fill=TOKENS["mist"], radius=RADIUS_PILL, name=f"btn-tema-{label}")
        text_node(client, fonts, panel, x, 684, 130, label, size=14, weight="bold",
                  color=TOKENS["surface"] if active else TOKENS["ink"], align="center")
    text_node(client, fonts, panel, 24, 730, 252, "Awalnya mengikuti pengaturan HP", size=13, color=TOKENS["ink-muted"])
    text_node(client, fonts, panel, 24, 774, 252, "Login opsional • Bukan alat medis", size=13, color=TOKENS["ink-muted"])
    return frame_id


def grid_pos(index: int) -> tuple[float, float]:
    col = index % GRID_COLS
    row = index // GRID_COLS
    return col * (FRAME_W + GRID_GAP_X), row * (FRAME_H + GRID_GAP_Y)


# ---------------------------------------------------------------------------
# Concentric nested radius: inner = outer radius - padding - border width
# ---------------------------------------------------------------------------

def concentric_radius(outer_radius: float, padding: float, border: float) -> float:
    return max(0.0, outer_radius - padding - border)


def _rounded_boxes(client: FigCraftClient, node_id: int) -> list[dict[str, Any]]:
    """All rectangles and frames below node_id, with absolute bounds, in paint order."""
    boxes: list[dict[str, Any]] = []
    for child in client.execute("node.get", {"id": node_id, "outline": True}).get("children", []):
        if child["type"] in ("RECTANGLE", "FRAME"):
            boxes.append(client.execute("node.get", {"id": child["id"]}))
        if child["type"] in ("FRAME", "GROUP"):
            boxes.extend(_rounded_boxes(client, child["id"]))
    return boxes


def apply_concentric_radius(client: FigCraftClient, screen_id: int, dry_run: bool = False) -> list[tuple[str, str, float, float]]:
    """Fix every box that hugs a corner of a rounded container inside one screen.

    "Nested" is geometric (most boxes are siblings of their card). A box whose gap to
    the corner is >= the outer radius does not share that curve and keeps its radius.
    The screen frame itself is only the phone mock-up, so it is never a container.
    """
    boxes = _rounded_boxes(client, screen_id)
    scrim = next((i for i, box in enumerate(boxes) if box["name"] == "scrim"), None)
    if scrim is not None:
        boxes = boxes[scrim + 1:]
    for order, box in enumerate(boxes):
        box["order"] = order
        radius = box.get("cornerRadius") or 0
        box["r"] = None if isinstance(radius, list) else min(radius, box["width"] / 2, box["height"] / 2)

    changes = []
    # Largest first, so a container is already corrected before its content.
    for box in sorted(boxes, key=lambda b: -b["width"] * b["height"]):
        # Icon glyphs (< 20 px) are drawings, not nested containers.
        if not box["r"] or min(box["width"], box["height"]) < 20:
            continue
        a = box["absoluteBounds"]
        holders = []
        for other in boxes:
            o = other["absoluteBounds"]
            if (other["order"] < box["order"] and other["r"]
                    and o["x"] <= a["x"] and o["y"] <= a["y"]
                    and o["x"] + o["width"] >= a["x"] + a["width"]
                    and o["y"] + o["height"] >= a["y"] + a["height"]):
                holders.append(other)
        if not holders:
            continue
        outer = min(holders, key=lambda b: b["width"] * b["height"])
        o = outer["absoluteBounds"]
        xs = (a["x"] - o["x"], o["x"] + o["width"] - a["x"] - a["width"])
        ys = (a["y"] - o["y"], o["y"] + o["height"] - a["y"] - a["height"])
        gaps = [min(dx, dy) for dx in xs for dy in ys if dx < outer["r"] and dy < outer["r"]]
        if not gaps:
            continue
        border = outer.get("strokeWeight", 0) if outer.get("strokes") else 0
        new = round(min(concentric_radius(outer["r"], min(gaps) - border, border), box["width"] / 2, box["height"] / 2), 1)
        if abs(new - box["r"]) < 0.5:
            continue
        changes.append((outer["name"], box["name"], round(box["r"], 1), new))
        box["r"] = new
        if not dry_run:
            client.execute("node.set", {"id": box["id"], "cornerRadius": new})
    return changes


def apply_brand_gradient(client: FigCraftClient, screen_id: int) -> None:
    """The logo's teal-to-deep-navy gradient on every navy surface, and a soft tint on the heroes."""
    for box in _rounded_boxes(client, screen_id):
        fills = box.get("fills") or []
        colour = fills[0].get("color") if fills else None
        if isinstance(colour, str) and colour.upper() == TOKENS["brand-navy"]:
            stops, start, end = [TOKENS["brand-teal"], TOKENS["brand-deep"]], [0, 0.5], [1, 0.5]
        elif box["name"] in ("onboarding-hero", "standby-hero"):
            stops, start, end = [TOKENS["aqua"], TOKENS["mist"]], [0.5, 0], [0.5, 1]
        else:
            continue
        client.execute("node.set", {"id": box["id"], "fills": [
            {"type": "linearGradient", "stops": stops, "from": start, "to": end}]})


# ---------------------------------------------------------------------------
# Dark mode: recolour a freshly built light screen
# ---------------------------------------------------------------------------

IS_DARK = False  # set while the dark set is being built
DARK_OFFSET_Y = 4400  # dark screens sit below the light ones on the canvas
DARK_INK = "#EAF3F3"
DARK_SHAPES = {  # light token -> dark value, for surfaces, borders and glyphs
    TOKENS["canvas"]: "#0B151B", TOKENS["surface"]: "#15232C", TOKENS["aqua"]: "#1E4A52",
    TOKENS["mist"]: "#1D3341", BORDER_SUBTLE: "#2A3D47", CANVAS_ALT: "#1B2C35", AQUA_SOFT: "#1A3A40",
    TOKENS["ink"]: DARK_INK, TOKENS["ink-muted"]: "#9FB4BA",
}
DARK_TEXT = {TOKENS["ink"]: DARK_INK, TOKENS["ink-muted"]: "#9FB4BA"}  # white text stays white
DARK_GRADIENT = ["#1F7A78", "#1F4E7A"]  # brighter than the light theme so buttons stand off the canvas
BAND_FILLS = {TOKENS["band-green"], TOKENS["band-yellow"], TOKENS["band-red"]}
# On dark cards a band icon carries its band colour (shape) with a dark mark.
DARK_ICONS = {"icon-band-circle": TOKENS["band-green"], "icon-band-triangle": TOKENS["band-yellow"],
              "icon-band-octagon": TOKENS["band-red"], "icon-band-mark": "#0B151B"}


def _painted(client: FigCraftClient, node_id: int) -> list[dict[str, Any]]:
    """Every layer below node_id, in paint order."""
    out: list[dict[str, Any]] = []
    for child in client.execute("node.get", {"id": node_id, "outline": True}).get("children", []):
        node = client.execute("node.get", {"id": child["id"]})
        node["type"] = child["type"]
        out.append(node)
        if child["type"] in ("FRAME", "GROUP"):
            out.extend(_painted(client, child["id"]))
    return out


def _solid(paints: list[dict[str, Any]] | None) -> str | None:
    colour = paints[0].get("color") if paints else None
    return colour.upper() if isinstance(colour, str) else None


def apply_dark(client: FigCraftClient, screen_id: int) -> None:
    """Recolour surfaces and text. Anything sitting on a band colour or a brand button keeps its light design."""
    screen = client.execute("node.get", {"id": screen_id})
    nodes = _painted(client, screen_id)
    screen_fill = _solid(screen.get("fills"))
    if screen_fill not in BAND_FILLS:
        client.execute("node.set", {"id": screen_id, "fill": DARK_SHAPES.get(screen_fill, screen_fill)})

    boxes: list[dict[str, Any]] = []  # opaque surfaces seen so far, with whether their content is protected
    tiles = []
    for node in nodes:
        a = node["absoluteBounds"]
        cx, cy = a["x"] + a["width"] / 2, a["y"] + a["height"] / 2
        if node["name"] == "scrim":
            client.execute("node.set", {"id": node["id"], "fill": "#000000"})
            boxes = []  # what is under the scrim does not hold what is drawn above it
            continue
        holders = [b for b in boxes
                   if b["x"] <= cx <= b["x"] + b["w"] and b["y"] <= cy <= b["y"] + b["h"]
                   and b["w"] * b["h"] >= a["width"] * a["height"]]
        holder = min(holders, key=lambda b: b["w"] * b["h"]) if holders else None
        protected = holder["protected"] if holder else screen_fill in BAND_FILLS
        if node["name"] == "logo-breathsafe":
            tiles.append((node, holder))
        fills = node.get("fills")
        fill = _solid(fills)
        gradient = bool(fills) and "stops" in fills[0]
        navy = fill == TOKENS["brand-navy"] or (gradient and node["name"] not in ("onboarding-hero", "standby-hero"))

        if not protected and node["name"] != "status-notch" and node["type"] != "GROUP":
            change: dict[str, Any] = {}
            if node["name"] in DARK_ICONS:
                change["fill"] = DARK_ICONS[node["name"]]
            elif gradient:
                stops = DARK_GRADIENT if navy else [DARK_SHAPES[TOKENS["aqua"]], DARK_SHAPES[TOKENS["surface"]]]
                start, end = ([0, 0.5], [1, 0.5]) if navy else ([0.5, 0], [0.5, 1])
                change["fills"] = [{"type": "linearGradient", "stops": stops, "from": start, "to": end}]
            elif node["type"] == "TEXT":
                if fill == TOKENS["brand-navy"]:
                    change["fill"] = DARK_INK
                elif fill in DARK_TEXT:
                    change["fill"] = DARK_TEXT[fill]
            elif fill in DARK_SHAPES:
                change["fill"] = DARK_SHAPES[fill]
            stroke = _solid(node.get("strokes"))
            if stroke in DARK_SHAPES:
                change["stroke"] = DARK_SHAPES[stroke]
            if change:
                client.execute("node.set", {"id": node["id"], **change})

        opacity = node.get("opacity")
        if node["type"] in ("RECTANGLE", "FRAME", "ELLIPSE") and (fill or gradient) and (opacity is None or opacity >= 0.9):
            boxes.append({"x": a["x"], "y": a["y"], "w": a["width"], "h": a["height"], "id": node["id"],
                          "protected": protected or fill in BAND_FILLS or (navy and node["type"] != "TEXT")})

    # The logo's navy end disappears on a dark canvas: give it a light tile (official colours stay).
    for logo, holder in tiles:
        parent = client.execute("node.find", {"name": "menu-drawer"})["ids"]
        in_drawer = logo["height"] == 56
        if holder and holder["h"] <= 48:  # onboarding pill: keep the whole pill light
            client.execute("node.set", {"id": holder["id"], "fill": TOKENS["canvas"]})
            for node in nodes:
                a = node["absoluteBounds"]
                if node["type"] == "TEXT" and node.get("characters") == "BreathSafe" and abs(a["y"] - holder["y"]) < 20:
                    client.execute("node.set", {"id": node["id"], "fill": TOKENS["ink"]})
            continue
        pad = 8 if in_drawer else 16
        target = parent[-1] if in_drawer and parent else screen_id
        tile = rect(client, target, logo["x"] - pad, logo["y"] - pad, logo["width"] + 2 * pad, logo["height"] + 2 * pad,
                    fill=TOKENS["canvas"], radius=16 if in_drawer else RADIUS_CARD, name="logo-tile")
        client.execute("node.reparent", {"ids": [logo["id"]], "parent": target})  # back on top of the tile


def main() -> None:
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)

    with FigCraftClient(HOST, PORT) as client:
        client.execute("file.new", {"name": "BreathSafe-v3"})
        client.execute("page.rename", {"name": "BreathSafe v3 — Layar & Token"})
        client.execute("page.setBackground", {"color": PAGE_BG})

        fonts = resolve_font(client)

        frames_to_export: list[tuple[str, str]] = []

        builders = [
            ("00-token-komponen", lambda x, y: build_token_frame(client, fonts, x, y)),
            ("00w-welcome", lambda x, y: build_welcome(client, fonts, x, y)),
            ("01-onboarding", lambda x, y: build_01_onboarding(client, fonts, x, y)),
            ("02-pantau-standby", lambda x, y: build_02_standby(client, fonts, x, y)),
            (
                "03-pantau-hijau",
                lambda x, y: build_pantau_band(
                    client,
                    fonts,
                    "03 Pantau: hijau",
                    "hijau",
                    "11,8",
                    "68%",
                    "01:14",
                    "19",
                    [14.2, 13.5, 12.9, 13.8, 12.4, 11.9, 12.1, 11.4, 10.9, 11.5, 12.0, 11.8],
                    "Log 1 mnt aktif",
                    x,
                    y,
                ),
            ),
            (
                "04-pantau-kuning",
                lambda x, y: build_pantau_band(
                    client,
                    fonts,
                    "04 Pantau: kuning",
                    "kuning",
                    "34,2",
                    "72%",
                    "01:42",
                    "48",
                    [14.8, 17.5, 21.0, 24.4, 28.2, 26.9, 31.4, 33.0, 35.1, 32.8, 33.9, 34.2],
                    "Siaga masker",
                    x,
                    y,
                ),
            ),
            (
                "05-pantau-merah",
                lambda x, y: build_pantau_band(
                    client,
                    fonts,
                    "05 Pantau: merah",
                    "merah",
                    "68,4",
                    "76%",
                    "02:05",
                    "92",
                    [36.0, 41.2, 48.8, 54.0, 58.6, 62.1, 65.4, 63.0, 69.2, 71.0, 67.5, 68.4],
                    "Berhenti → cek",
                    x,
                    y,
                ),
            ),
            ("06-prompt-cek-masker", lambda x, y: build_06_prompt_masker(client, fonts, x, y)),
            ("07-ringkasan-shift", lambda x, y: build_07_ringkasan(client, fonts, x, y)),
            ("07b-ringkasan-peta", lambda x, y: build_07_ringkasan(client, fonts, x, y, map_loaded=True)),
            ("08-riwayat", lambda x, y: build_08_riwayat(client, fonts, x, y)),
            ("09a-komunitas-belum-login", lambda x, y: build_09a_komunitas_belum_login(client, fonts, x, y)),
            ("09-bagikan", lambda x, y: build_09_bagikan(client, fonts, x, y)),
            ("10-koordinator", lambda x, y: build_10_koordinator(client, fonts, x, y)),
            ("11-pengaturan", lambda x, y: build_11_pengaturan(client, fonts, x, y)),
            ("12-menu-geser", lambda x, y: build_12_menu(client, fonts, x, y)),
        ]

        global IS_DARK
        for dark in (False, True):
            IS_DARK = dark
            cell = tall = 0
            for slug, builder in builders:
                if dark and slug.startswith("00-"):  # the token sheet documents the light values
                    continue
                if slug.startswith("07"):  # tall screens get their own column beside the grid
                    gx, gy = (GRID_COLS + tall) * (FRAME_W + GRID_GAP_X), 0
                    tall += 1
                else:
                    gx, gy = grid_pos(cell)
                    cell += 1
                fid = builder(gx, gy + (DARK_OFFSET_Y if dark else 0))
                apply_concentric_radius(client, fid)
                apply_brand_gradient(client, fid)
                if dark:
                    apply_dark(client, fid)
                    name = client.execute("node.get", {"id": fid})["name"]
                    client.execute("node.set", {"id": fid, "name": f"Gelap · {name}"})
                frames_to_export.append((f"dark/{slug}" if dark else slug, fid))
        IS_DARK = False
        (EXPORT_DIR / "dark").mkdir(exist_ok=True)
        # Welcome and side menu must have their light logo tile, or the logo vanishes into the dark canvas.
        tiles = client.execute("node.find", {"name": "logo-tile", "limit": 10})["total"]
        if tiles != 2:
            raise FigCraftError(f"expected 2 logo tiles in the dark set, found {tiles}; rebuild")

        client.execute(
            "file.save",
            {
                "path": str(FIGCRAFT_PATH),
                "overwrite": True,
            },
        )

        for slug, fid in frames_to_export:
            client.execute(
                "file.export",
                {
                    "ids": [fid],
                    "format": "png",
                    "scale": 2,
                    "path": str(EXPORT_DIR / f"{slug}.png"),
                },
            )


if __name__ == "__main__":
    main()
