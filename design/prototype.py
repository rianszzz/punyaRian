#!/usr/bin/env python3
"""Build design/prototype.html: the exported screens plus clickable hotspots.

Needs FigCraft running with the design open (--control 7979); hotspot positions
come from the design itself. Run after build.py whenever the design changes:
    python3 -B design/prototype.py
"""

from __future__ import annotations

import json
from pathlib import Path

from build import FigCraftClient

OUT = Path(__file__).resolve().parent / "prototype.html"

# id -> (export slug, frame name, title)
SCREENS = {
    "s0w": ("00w-welcome", "00w Welcome", "Welcome"),
    "s01": ("01-onboarding", "01 Onboarding", "01 Onboarding"),
    "s02": ("02-pantau-standby", "02 Pantau: standby", "02 Standby"),
    "s03": ("03-pantau-hijau", "03 Pantau: hijau", "03 Hijau"),
    "s04": ("04-pantau-kuning", "04 Pantau: kuning", "04 Kuning"),
    "s05": ("05-pantau-merah", "05 Pantau: merah", "05 Merah"),
    "s06": ("06-prompt-cek-masker", "06 Prompt cek masker", "06 Cek masker"),
    "s07": ("07-ringkasan-shift", "07 Ringkasan shift", "07 Ringkasan"),
    "s07m": ("07b-ringkasan-peta", "07b Peta ringkasan", "07b Peta"),
    "s08": ("08-riwayat", "08 Riwayat", "08 Riwayat"),
    "s09a": ("09a-komunitas-belum-login", "09a Komunitas: belum login", "09a Belum login"),
    "s09": ("09-bagikan", "09 Bagikan", "09 Bagikan"),
    "s10": ("10-koordinator", "10 Koordinator", "10 Koordinator"),
    "s11": ("11-pengaturan", "11 Pengaturan", "11 Pengaturan"),
    "s12": ("12-menu-geser", "12 Menu geser", "12 Menu"),
    "s00": ("00-token-komponen", "00 Token", "00 Token"),
}

# Targets: a screen id, "community" (09a or 09 by login state), or "toast:<text>".
# "back" returns to the screen the side menu was opened from.
# A source is a layer name prefix / exact text, or a fixed (x, y, w, h) rectangle.
BACK = (20, 50, 42, 42)
MAPS = "https://www.google.com/maps/search/?api=1&query=-6.38214,106.83176"  # PEAK_LAT/LON in build.py
FULL = (0, 0, 390, 844)
MENU = ("btn-menu", "s12", "Buka menu")
HERO = (20, 96, 350, 336)
HOTSPOTS: dict[str, list[tuple]] = {
    "s0w": [(FULL, "s01", "Lewati animasi")],
    "s01": [("btn-Aktifkan", "s02"), ("btn-Lewati", "s02")],
    "s02": [MENU, ("btn-Mulai Shift", "s03")],
    "s03": [MENU, (HERO, "s04", "Simulasikan band berikutnya"), ("btn-Akhiri", "s07")],
    "s04": [MENU, (HERO, "s05", "Simulasikan band berikutnya"), ("btn-Akhiri", "s07")],
    "s05": [MENU, (HERO, "s03", "Simulasikan band berikutnya"), ("btn-Akhiri", "s07")],
    "s06": [("btn-tutup", "s05")],
    "s07": [(BACK, "s08", "Kembali"), ("btn-Bagikan", "community"), ("btn-Selesai", "s02"),
            ("btn-Tampilkan peta", "s07m"), ("btn-Buka di Maps", MAPS)],
    "s07m": [(BACK, "s08", "Kembali"), ("btn-Bagikan", "community"), ("btn-Selesai", "s02"),
             ("btn-matikan-peta", "mapoff", "Matikan peta"), ("btn-Buka di Maps", MAPS)],
    "s08": [MENU, ((20, 200, 350, 164), "s07", "Shift hari ini"),
            ((20, 372, 350, 164), "s07", "Shift kemarin"),
            ((20, 544, 350, 164), "s07", "Shift 1 Desember"),
            ("btn-lokasi-1", "s07@372", "Lihat lokasi hari ini"),
            ("btn-lokasi-2", "s07@372", "Lihat lokasi kemarin")],
    "s09a": [MENU, ("btn-masuk-google", "s09"), ("btn-gabung-kode", "s09"), ("btn-Buat Basecamp", "s10")],
    "s09": [(BACK, "s07", "Kembali"),
            ("btn-Setuju", "toast:Terkirim (simulasi, tidak ada data yang dikirim)")],
    "s10": [MENU],
    "s11": [MENU, ("Keluar", "logout"),
            ("btn-hapus-akun", "toast:Prototipe: akun tidak benar-benar dihapus"),
            ("btn-Hapus Semua", "toast:Prototipe: tidak ada data yang dihapus")],
    "s12": [("btn-nav-Pantau", "s02"), ("btn-nav-Riwayat", "s08"), ("btn-nav-Komunitas", "community"),
            ("btn-nav-Koordinator", "s10"), ("btn-nav-Pengaturan", "s11"), ((300, 0, 90, 844), "back", "Tutup menu"),
            ("btn-tema-Terang", "theme:light", "Tema terang"), ("btn-tema-Gelap", "theme:dark", "Tema gelap")],
    "s00": [],
}
DOCK = {"Pantau": "s02", "Riwayat": "s08", "Komunitas": "community", "Pengaturan": "s11"}
NO_DOCK = {"s00", "s0w", "s01", "s06", "s12"}


def layers(client: FigCraftClient, node_id: int):
    for child in client.execute("node.get", {"id": node_id, "outline": True}).get("children", []):
        yield client.execute("node.get", {"id": child["id"]}), child
        if child["type"] in ("FRAME", "GROUP"):
            yield from layers(client, child["id"])


def frame_id(client: FigCraftClient, frame_name: str, dark: bool = False) -> int:
    wanted = f"Gelap · {frame_name}" if dark else frame_name
    for node_id in client.execute("node.find", {"name": frame_name, "type": "FRAME"})["ids"]:
        if client.execute("node.get", {"id": node_id})["name"].startswith(wanted):
            return node_id
    raise SystemExit(f"frame not found: {wanted}")


def image(client: FigCraftClient, node_id: int) -> str:
    data = client.execute("file.export", {"ids": [node_id], "format": "webp", "scale": 1.5})["data"]
    return f"data:image/webp;base64,{data}"


def screen_hotspots(client: FigCraftClient, sid: str, frame_name: str) -> list[dict]:
    found = [frame_id(client, frame_name)]
    origin = client.execute("node.get", {"id": found[0]})["absoluteBounds"]
    height = origin["height"]
    nodes = list(layers(client, found[0]))

    def bounds(source) -> tuple[float, float, float, float]:
        if isinstance(source, tuple):
            return source
        for node, info in nodes:
            if node["name"].startswith(source) and source.startswith("btn-") or info.get("characters") == source:
                a = node["absoluteBounds"]
                return a["x"] - origin["x"], a["y"] - origin["y"], a["width"], a["height"]
        raise SystemExit(f"{sid}: hotspot source not found: {source}")

    spots = []
    for source, target, *label in HOTSPOTS[sid]:
        x, y, w, h = bounds(source)
        # Keep every hit area at least 48 px, centred on the layer.
        x, w = x - max(0, 48 - w) / 2, max(w, 48)
        y, h = y - max(0, 48 - h) / 2, max(h, 48)
        name = label[0] if label else str(source).removeprefix("btn-")
        spots.append({"r": [x, y, w, h], "to": target, "label": name})
    if sid not in NO_DOCK:
        for index, (name, target) in enumerate(DOCK.items()):
            spots.append({"r": [24 + index * 85.5, height - 88, 85.5, 64], "to": target, "label": name})
    return spots, height


TEMPLATE = """<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BreathSafe Prototype</title>
<style>
  :root { color-scheme: light; }
  :root[data-theme="dark"] { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #DDE5E4; color: #0F2A36; font: 15px/1.45 Inter, system-ui, sans-serif;
         display: flex; flex-wrap: wrap; gap: 24px; justify-content: center; align-items: flex-start; padding: 16px; }
  aside { flex: 1 1 260px; max-width: 340px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  p, li { margin: 4px 0; color: #4A5F66; }
  ul { padding-left: 18px; }
  nav { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
  nav button, .tool { border: 1.5px solid #14395A; background: #fff; color: #14395A; border-radius: 999px;
                      padding: 7px 12px; font: 600 13px/1 inherit; font-family: inherit; cursor: pointer; }
  nav button[aria-current="true"], .tool[aria-pressed="true"] { background: linear-gradient(90deg, #186060, #0C234D); color: #fff; }
  /* Fits the window height; the 390:844 ratio is the design frame. */
  #phone { width: min(390px, 100%, calc((100vh - 32px) * 390 / 844)); min-width: 300px; aspect-ratio: 390 / 844;
           overflow: hidden auto; border-radius: 32px; scrollbar-width: none; }
  #page { position: relative; }
  #phone img { display: block; width: 100%; }
  .spot { position: absolute; display: block; border: 0; background: transparent; cursor: pointer; border-radius: 12px; padding: 0; }
  .spot:focus-visible, .show .spot { outline: 2px dashed #186060; background: rgba(24,96,96,.18); }
  #toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: #14395A; color: #fff;
           padding: 12px 18px; border-radius: 999px; max-width: 90vw; }
  #toast:empty { display: none; }
  :root[data-theme="dark"] body { background: #05090C; color: #EAF3F3; }
  :root[data-theme="dark"] p, :root[data-theme="dark"] li { color: #9FB4BA; }
  :root[data-theme="dark"] nav button, :root[data-theme="dark"] .tool { background: #15232C; color: #EAF3F3; border-color: #4A6B76; }
  :root[data-theme="dark"] nav button[aria-current="true"], :root[data-theme="dark"] .tool[aria-pressed="true"] { background: #1F7A78; color: #fff; }
  :root[data-theme="dark"] #wipe { background: #0B151B; }
  /* Splash: a canvas-coloured cover is clipped away left to right, revealing the logo and name. */
  #wipe { position: absolute; left: 0; width: 100%; top: 28%; height: 40%; background: #F5F8F7;
          pointer-events: none; animation: wipe 1.2s .2s cubic-bezier(.65,0,.35,1) forwards; }
  @keyframes wipe { from { clip-path: inset(0 0 0 0); } to { clip-path: inset(0 0 0 100%); } }
  @media (prefers-reduced-motion: reduce) { #wipe { display: none; } }
</style>
</head>
<body>
<main id="phone"><div id="page"><img id="screen" alt=""><div id="fx"></div><div id="spots"></div></div></main>
<aside>
  <h1>BreathSafe v3</h1>
  <p>Prototipe klik dari draf desain. Semua data simulasi; tidak ada login atau pengiriman sungguhan.</p>
  <button class="tool" id="reveal" aria-pressed="false">Tampilkan area klik</button>
  <button class="tool" id="restart">Mulai ulang</button>
  <button class="tool" id="theme" aria-pressed="false">Mode gelap</button>
  <nav id="list" aria-label="Daftar layar"></nav>
  <p><b>Coba alur ini:</b></p>
  <ul>
    <li>Welcome, Onboarding, lalu Mulai Shift.</li>
    <li>Tombol menu (kiri atas) membuka menu geser.</li>
    <li>Ketuk kartu angka untuk ganti band. Di merah, tunggu 4 detik (meniru berhenti aman).</li>
    <li>Akhiri Shift, gulir ringkasan, Tampilkan peta, Buka di Maps.</li>
    <li>Riwayat, Lihat lokasi. Bagikan, Masuk dengan Google.</li>
    <li>Mode gelap: tombol di atas, atau Tampilan di menu geser.</li>
  </ul>
  <p>Saat memberi masukan, sebutkan nomor layarnya.</p>
</aside>
<div id="toast" role="status"></div>
<script>
const DATA = __DATA__;
const $ = id => document.getElementById(id);
let loggedIn = false, prompted = false, promptTimer, splashTimer, toastTimer, current = "s02", beforeMenu = "s02", mapAllowed = false, scrollTo_ = 0, dark = matchMedia("(prefers-color-scheme: dark)").matches;

function toast(text) {
  $("toast").textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").textContent = "", 2600);
}

function go(target) {
  if (target.startsWith("toast:")) return toast(target.slice(6));
  if (target === "logout") { loggedIn = false; target = "s09a"; }
  if (target.startsWith("theme:")) { dark = target === "theme:dark"; return render(); }
  if (target === "back") target = beforeMenu;
  [target, scrollTo_ = 0] = target.split("@");
  if (target === "mapoff") { mapAllowed = false; target = "s07"; }
  else if (target === "s07" && mapAllowed) target = "s07m";  // the consent is remembered
  if (target === "s12" && current !== "s12") beforeMenu = current;
  if (target === "community") target = loggedIn ? "s09" : "s09a";
  if (location.hash === "#" + target) render(); else location.hash = target;
}

function render() {
  const id = DATA[location.hash.slice(1)] ? location.hash.slice(1) : "s0w";
  current = id;
  const screen = DATA[id];
  if (id === "s09") loggedIn = true;
  if (id === "s07m") mapAllowed = true;
  $("screen").src = dark ? screen.dark : screen.img;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("theme").setAttribute("aria-pressed", dark);
  $("screen").alt = "Layar " + screen.title;
  $("screen").style.aspectRatio = `390 / ${screen.h}`;
  $("spots").replaceChildren(...screen.spots.map(spot => {
    const [x, y, w, h] = spot.r;
    const link = spot.to.startsWith("https://");
    const button = document.createElement(link ? "a" : "button");
    if (link) Object.assign(button, { href: spot.to, target: "_blank", rel: "noopener" });
    button.className = "spot";
    button.setAttribute("aria-label", spot.label);
    button.title = spot.label;
    button.style.cssText = `left:${x / 3.9}%;top:${100 * y / screen.h}%;width:${w / 3.9}%;height:${100 * h / screen.h}%`;
    if (!link) button.onclick = () => go(spot.to);
    return button;
  }));
  $("phone").scrollTop = scrollTo_ * $("phone").clientWidth / 390;
  scrollTo_ = 0;
  for (const item of $("list").children) item.setAttribute("aria-current", item.dataset.id === id);

  // A new element each time restarts the CSS animation.
  const wipe = document.createElement("div");
  wipe.id = "wipe";
  $("fx").replaceChildren(...(id === "s0w" ? [wipe] : []));
  clearTimeout(splashTimer);
  if (id === "s0w") splashTimer = setTimeout(() => go("s01"), 2400);

  // F-22: the mask prompt appears once per red episode.
  clearTimeout(promptTimer);
  if (id !== "s05" && id !== "s06") prompted = false;
  if (id === "s05" && !prompted) promptTimer = setTimeout(() => { prompted = true; go("s06"); }, 4000);
}

for (const [id, screen] of Object.entries(DATA)) {
  const item = document.createElement("button");
  item.dataset.id = id;
  item.textContent = screen.title;
  item.onclick = () => go(id);
  $("list").append(item);
}
$("reveal").onclick = () => $("reveal").setAttribute("aria-pressed", $("phone").classList.toggle("show"));
$("restart").onclick = () => { loggedIn = false; prompted = false; mapAllowed = false; go("s0w"); };
$("theme").onclick = () => { dark = !dark; render(); };
addEventListener("hashchange", render);
render();
</script>
</body>
</html>
"""


def main() -> None:
    data = {}
    with FigCraftClient() as client:
        for sid, (_, frame_name, title) in SCREENS.items():
            spots, height = screen_hotspots(client, sid, frame_name) if sid != "s00" else ([], 844)
            data[sid] = {"title": title, "h": height, "spots": spots,
                         "img": image(client, frame_id(client, frame_name)),
                         "dark": image(client, frame_id(client, frame_name, dark=sid != "s00"))}
    OUT.write_text(TEMPLATE.replace("__DATA__", json.dumps(data)), encoding="utf-8")
    print(f"{OUT.name}: {len(data)} screens, {sum(len(s['spots']) for s in data.values())} hotspots, "
          f"{OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
