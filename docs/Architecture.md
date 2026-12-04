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
| Frontend | Vite + React + JavaScript (JSX), `vite-plugin-pwa` | Ringan, PWA tanpa app store |
| Penyimpanan HP | IndexedDB via `idb` | Log shift besar, bertahan setelah reload |
| Backend | Node 22 + Hono + JavaScript (ESM), tanpa build step | Kecil dan mudah dibaca |
| Auth | `better-auth` (Google provider) | State, PKCE, sesi, dan cookie tidak ditulis sendiri |
| Database | Supabase Postgres (diputuskan 4 Des) | Dipakai sebagai Postgres saja; detail dan deployment di `TRD.md` |
| Validasi | `zod` | Di batas API |
| Test | Vitest | Satu runner untuk dua folder |

Tidak dipakai (sengaja): state manager global, ORM besar, library peta/chart (cukup SVG), monorepo tooling.

## Struktur folder

```
frontend/
  src/
    main.jsx          # titik masuk
    app/              # routing, layout, bottom nav, menu geser, welcome
    features/
      live/           # layar pantau, wake lock
      shift/          # ringkasan, riwayat
      mask-check/     # prompt berhenti aman
      community/      # berbagi opt-in, dashboard koordinator
      settings/       # onboarding, persetujuan, hapus data, akun
    domain/           # JS murni tanpa React/DOM: band, koreksi, rata-rata, stop, ringkasan, komunitas;
                      # position.js (posisi, label area), copy.js (teks bersama)
    data/             # feed (simulator; Bluetooth menyusul), geolokasi, perekam, IndexedDB (store.js),
                      # klien API (api.js), operasi akun (account.js), sesi (session.js)
    ui/               # komponen, hook, tema, dan CSS bersama (tokens.css, base.css)
    test/             # alat bantu test
  .env.example        # hanya nilai publik
backend/
  src/
    server.js         # listen
    app.js            # app Hono: middleware dan rute (bisa dites tanpa listen)
    env.js            # validasi env saat start (gagal cepat)
    auth.js           # konfigurasi better-auth, origin tepercaya
    guards.js         # CSRF, sesi, rate limit, validasi body
    errors.js         # bentuk error, log aman
    days.js           # tanggal WIB, jendela 30 hari
    health.js         # /api/health, /api/health/ready
    me.js             # /api/me
    basecamps.js      # /api/basecamps
    contributions.js  # /api/contributions, contributor_tag, ambang privasi
    db/
      pool.js         # koneksi dan transaksi
      migrate.js      # penjalan migrasi
  migrations/         # NNN_nama.sql
  test/               # *.test.js
  .env.example        # nama variabel saja, tanpa nilai rahasia
```

## Aturan kode

Kode ditulis dalam JavaScript (JS/JSX) dengan typedef JSDoc singkat. Tidak ada pengecekan tipe maupun `tsconfig`, jadi **test adalah jaring pengaman**.

1. `domain/` tidak mengimpor React, DOM, atau jaringan. Setiap modul berlogika punya `*.test.js` (`copy.js` hanya konstanta teks).
2. Arah dependensi: `app → features | ui | data`, `features → domain | data | ui`, `ui → domain | data`, `data → domain`. Feature tidak saling mengimpor: yang dipakai bersama ditaruh di `ui/` (komponen, hook, `base.css`) atau `domain/` (fakta domain).
3. Di frontend:
   - Operasi akun dan server (gabung/buat basecamp, bagikan, tarik persetujuan, ringkasan, keluar, hapus akun) lewat `data/account.js`, yang juga menjalankan langkah lanjutannya (sesi, persetujuan).
   - Status "belum tersimpan" dimiliki store (`unsaved()` dan `subscribe()`); UI hanya membacanya.
   - Layar membaca shift lewat recorder (`listShifts`, `getShift`, `getMinutes`), yang menunggu pemulihan shift terputus selesai (di dalam `data/`). Menghapus juga lewat recorder.
4. Backend: satu modul per fitur di `src/` (rute, validasi, aturan bisnis, dan SQL-nya); tidak ada lapisan `routes`/`services`. `db/` hanya koneksi dan migrasi. SQL selalu berparameter.
5. File per tanggung jawab; pecah jika sulit dibaca (patokan ±200 baris).
6. Abstraksi baru hanya jika sudah ada dua pemakai. Satu pengecualian: antarmuka `Feed` (simulator sekarang, Bluetooth saat Final Day).

```js
/** @typedef {{ t: number, pm25: number, pm10: number, temp: number, rh: number }} Reading */
/**
 * @typedef {object} Feed
 * @property {(onReading: (reading: Reading) => void) => () => void} start Mengembalikan stop().
 * @property {boolean} simulated Menentukan label "DATA SIMULASI".
 * @property {() => number} [now] Hanya untuk feed berjam sendiri (simulator dipercepat).
 */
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
