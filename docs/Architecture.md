# Architecture

## Gambaran

```mermaid
flowchart LR
  U[Unit clip<br/>Final Day] -. Web Bluetooth .-> P
  S[Simulator feed] --> P
  subgraph HP[HP rider - Android Chrome]
    P[PWA React] --> DB[(IndexedDB<br/>log shift)]
  end
  P -- "opt-in: tanggal, jam, area, band" --> API
  subgraph Server
    API[API Hono] --> SQL[(Supabase Postgres)]
  end
  API <--> G[Google OAuth]
  C[Koordinator] --> API
```

Prinsip: **HP adalah sumber kebenaran data pribadi.** Server hanya menyimpan akun, basecamp, dan kontribusi anonim.

## Stack

| Bagian | Pilihan | Alasan |
| --- | --- | --- |
| Frontend | Vite + React + TypeScript, `vite-plugin-pwa` | Ringan, PWA tanpa app store |
| Penyimpanan HP | IndexedDB via `idb` | Log shift besar, bertahan setelah reload |
| Backend | Node 22 + Hono + TypeScript | Kecil dan mudah dibaca |
| Auth | `better-auth` (Google provider) | State, PKCE, sesi, dan cookie tidak ditulis sendiri |
| Database | Supabase Postgres (diputuskan 4 Des) | Dipakai sebagai Postgres saja; detail dan deployment di `TRD.md` |
| Validasi | `zod` | Di batas API |
| Test | Vitest | Satu runner untuk dua folder |

Tidak dipakai (sengaja): state manager global, ORM besar, library peta/chart (cukup SVG), monorepo tooling.

## Struktur folder (boilerplate)

```
frontend/
  src/
    app/              # routing, layout, bottom nav
    features/
      live/           # layar pantau
      shift/          # log, ringkasan, riwayat
      mask-check/     # prompt berhenti aman
      community/      # berbagi opt-in, dashboard koordinator
      settings/       # perangkat, persetujuan, hapus data
    domain/           # TS murni tanpa React/DOM: band, koreksi, rata-rata, stop, ringkasan
    data/             # feed (simulator | bluetooth), IndexedDB, klien API
    ui/               # komponen dan token desain bersama
  .env.example        # hanya nilai publik
backend/
  src/
    routes/           # HTTP: parse, validasi, panggil service
    services/         # aturan bisnis (basecamp, kontribusi, agregasi)
    db/               # skema dan query
    auth.ts           # konfigurasi better-auth
    env.ts            # validasi env saat start (gagal cepat)
    app.ts            # app Hono (bisa dites tanpa listen)
    server.ts         # listen
  .env.example        # nama variabel saja, tanpa nilai rahasia
```

## Aturan kode

1. `domain/` tidak mengimpor React, DOM, atau jaringan. Setiap modulnya punya `*.test.ts`.
2. Arah dependensi: `features → domain | data | ui`. Feature tidak saling mengimpor.
3. Backend: `routes → services → db`. Query SQL hanya di `db/` dan selalu berparameter.
4. File per tanggung jawab; pecah jika sulit dibaca (patokan ±200 baris).
5. Abstraksi baru hanya jika sudah ada dua pemakai. Satu pengecualian: antarmuka `Feed` (simulator sekarang, Bluetooth saat Final Day).

```ts
type Reading = { t: number; pm25: number; pm10: number; temp: number; rh: number };
type Feed = { start(onReading: (r: Reading) => void): () => void }; // mengembalikan stop()
```

## Model data

**HP (IndexedDB)**
- `shifts`: id, startedAt, endedAt, simulated, peak `{t, pm25, lat?, lon?}`
- `minutes`: shiftId, t, pm25Raw, pm25, pm10, temp, rh, band, lat?, lon?
- `consent`: location, share, map, waktu persetujuan

**Server (Postgres, schema `breathsafe`)**
- tabel `better-auth`: user, session, account
- `basecamp`: id, name, invite_code, coordinator_id
- `membership`: user_id, basecamp_id
- `contribution`: basecamp_id, date, hour, area_cell, band, contributor_tag

`contributor_tag = HMAC(CONTRIB_SECRET, userId + date)`: cukup untuk menghitung kontributor unik dan menghapus data milik rider yang menarik persetujuan, tanpa menyimpan `user_id` di baris kontribusi. Ini **pseudonim**, bukan anonim penuh: siapa pun yang memegang secret dan tabel user bisa mengaitkannya kembali. Teks persetujuan harus jujur soal ini.

## API

| Method | Path | Akses |
| --- | --- | --- |
| * | `/api/auth/*` | publik (better-auth) |
| GET | `/api/me` | login |
| POST | `/api/basecamps` | login (menjadi koordinator) |
| POST | `/api/basecamps/join` | login |
| POST | `/api/contributions` | anggota |
| DELETE | `/api/contributions` | pemilik |
| GET | `/api/basecamps/:id/summary` | koordinator basecamp itu |
| DELETE | `/api/me` | pemilik |

## Peta (Google Maps)

- Iframe `https://www.google.com/maps/embed/v1/place?key=…&q=<lat>,<lon>`, dibuat hanya setelah `consent.map`.
- Key: `VITE_GOOGLE_MAPS_EMBED_KEY`. Publik secara desain (terlihat di browser), jadi **wajib** dibatasi ke HTTP referrer aplikasi dan ke Maps Embed API saja. Jangan pakai key ini untuk API lain.
- CSP: `frame-src https://www.google.com`. Service worker tidak meng-cache peta.

## Keamanan

- Secret server: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `CONTRIB_SECRET`, hanya di `backend/.env` (git-ignored) atau secret store hosting.
- Variabel `VITE_*` masuk ke bundle publik: **jangan pernah** berisi secret (Maps Embed key di atas bukan secret, tetapi harus dibatasi).
- Frontend dan API satu origin (proxy Vite saat dev, reverse proxy saat produksi) sehingga cookie first-party dan tanpa CORS terbuka.
- Tolak kontribusi di luar rentang waktu wajar; batas ukuran payload; rate limit.
- Risiko diterima untuk demo: akun palsu bisa menembus ambang 3 kontributor. Untuk pilot, koordinator menyetujui anggota.

## Hardware (Final Day, di luar folder saat ini)

PMS5003 (50×38×21 mm, 0–500 µg/m³), blower BLDC 5 V, AHT20 (I²C), Seeed XIAO nRF52840 (BLE 5), 3 LED, Li-Po 5.000 mAh di pinggang. Estimasi runtime ≈13,5 jam (asumsi belum diukur). Device membuang frame dengan checksum gagal.

## Deployment

Docker Compose (nginx + api) di balik Cloudflare Tunnel, domain `breathsafe.web.id`. Lihat `TRD.md`.
