# BreathSafe — Technical Requirement Document (TRD)

Versi 1.0 · 4 Des 2026 · Desain disetujui tim. Dokumen ini menjadi kontrak teknis; jika bertentangan dengan `Architecture.md`, TRD yang berlaku.
Kebutuhan fungsional ada di `Requirements.md` (F-xx, NF-xx), tampilan di `Design.md`.

## 1. Ruang lingkup

PWA Android Chrome + API kecil + Postgres. Data pembacaan dan log shift **tetap di HP**. Server hanya menyimpan akun, basecamp, dan kontribusi pseudonim.
Tahap ini: infrastruktur dan boilerplate. Fitur (T-30 dst.) menyusul. Firmware di luar lingkup.

## 2. Arsitektur deployment

```mermaid
flowchart LR
  U[HP rider] -- HTTPS --> CF[Cloudflare<br/>DNS · TLS · CDN · WAF]
  CF -- Tunnel keluar --> T[cloudflared]
  subgraph Host Docker
    T --> N[web: nginx<br/>statis + reverse proxy :8080]
    N -- /api --> A[api: Node 22 + Hono :3000]
  end
  A -- TLS, session pooler --> DB[(Supabase Postgres<br/>schema breathsafe)]
  A <--> G[Google OAuth]
  U -. setelah diketuk .-> M[Google Maps Embed]
```

| Layanan | Image | Port | Terbuka ke |
| --- | --- | --- | --- |
| `web` | `nginxinc/nginx-unprivileged:stable-alpine` + hasil build frontend | 8080 | host lokal `127.0.0.1:8080` dan `cloudflared` |
| `api` | build dari `backend/` (`node:22-alpine`, user non-root) | 3000 | hanya jaringan compose |
| `cloudflared` | `cloudflare/cloudflared:latest` (profil `tunnel`) | — | keluar saja |

**nginx diperlukan** karena frontend dan API harus satu origin (cookie first-party, tanpa CORS), file statis perlu dilayani, dan header keamanan dipasang di satu tempat. cloudflared tidak melayani file statis.

## 3. Stack

| Bagian | Pilihan |
| --- | --- |
| Frontend | Vite, React, JavaScript (JSX), React Router, `vite-plugin-pwa`, `idb`, CSS biasa dengan variabel (token `Design.md`), font Inter self-host (`@fontsource-variable/inter`) |
| Backend | Node 22, JavaScript (ESM), Hono, `@hono/node-server`, `better-auth` (Google), `pg`, `zod`. Tanpa build step: `node src/server.js` |
| Database | Supabase Postgres 17 (hanya sebagai Postgres) |
| Test | Vitest di kedua folder; SQL backend diuji dengan `@electric-sql/pglite` (dev saja) |
| Paket | npm, `package-lock.json` di-commit; tanpa monorepo tooling |

Tidak dipakai: `supabase-js`, Supabase Auth, anon/service key, ORM, state manager global, library chart/peta, Tailwind, TypeScript (diputuskan 4 Des 2026: JS dengan typedef JSDoc singkat, tanpa pengecekan tipe dan tanpa `tsconfig`).

## 4. Kontrak antar bagian

- Semua path API diawali `/api`. nginx meneruskan path **apa adanya**.
- `GET /api/health` → `200 {"status":"ok"}` (tanpa DB). `GET /api/health/ready` → `200` jika query `select 1` berhasil, selain itu `503 {"status":"unavailable"}`.
- Auth: `/api/auth/*` (better-auth). `GET /api/me` → `401` tanpa sesi.
- Error: `{"error":{"code":"string","message":"string"}}`. Kecuali `/api/auth/*`, yang memakai bentuk bawaan better-auth `{code,message}`, dan `503` dari `ready`.
- Callback OAuth selalu mengikuti `APP_URL`: untuk login lewat Vite, set `APP_URL=http://localhost:5173`.
- Endpoint better-auth `/get-access-token`, `/refresh-token`, `/account-info`, `/list-sessions` dimatikan agar token Google tidak sampai ke browser.
- Dev: Vite `:5173` mem-proxy `/api` ke `http://localhost:3000`.
- `better-auth`: `baseURL = APP_URL` (tidak ditebak dari header), `trustedOrigins` = `APP_URL`, ditambah `http://localhost:5173` hanya jika `APP_URL` localhost. IP klien dari `X-Real-IP`.
- nginx → api meneruskan `Host $http_host`, `X-Real-IP $remote_addr`, dan `X-Forwarded-Proto` dari permintaan masuk (jatuh ke `$scheme` bila kosong).
- PWA: `navigateFallbackDenylist: [/^\/api\//]` agar service worker tidak membajak callback OAuth; registrasi SW lewat file (`injectRegister: 'script'`), bukan inline (CSP).
- PWA: `workbox.skipWaiting` dan `clientsClaim` disetel eksplisit di `frontend/vite.config.js` (`autoUpdate` hanya menyetelnya sendiri jika `injectRegister: 'auto'`), agar versi baru tidak menunggu semua tab ditutup. Tanpa muat ulang paksa, karena itu mengakhiri shift yang berjalan.
- Endpoint fitur sesuai tabel API di `Architecture.md`.

## 5. Database

Schema `breathsafe`, **tidak** diekspos ke Data API Supabase (Data API dimatikan). RLS diaktifkan tanpa policy pada semua tabel sebagai lapis kedua. Backend adalah satu-satunya klien.

```mermaid
erDiagram
  user ||--o{ session : punya
  user ||--o{ account : punya
  user ||--o{ basecamp : "mengoordinasi"
  user ||--o{ membership : ikut
  basecamp ||--o{ membership : berisi
  basecamp ||--o{ contribution : menerima

  user { text id PK
    text name
    text email UK
    boolean emailVerified
    text image
    timestamptz createdAt
    timestamptz updatedAt }
  session { text id PK
    text userId FK
    text token UK
    timestamptz expiresAt }
  account { text id PK
    text userId FK
    text providerId
    text accountId }
  verification { text id PK
    text identifier
    text value
    timestamptz expiresAt }
  basecamp { uuid id PK
    text name
    text invite_code UK
    text coordinator_id FK
    timestamptz created_at }
  membership { uuid basecamp_id PK,FK
    text user_id PK,FK
    timestamptz joined_at }
  contribution { bigint id PK
    uuid basecamp_id FK
    date day
    smallint hour
    text area_cell
    text band
    text contributor_tag
    timestamptz created_at }
```

Aturan:

- Tabel `user`, `session`, `account`, `verification` mengikuti skema `better-auth` versi terpasang (dibuat dengan CLI-nya, disimpan sebagai migrasi SQL).
- Semua FK memakai `on delete cascade`: `session`/`account`/`membership.user_id`/`basecamp.coordinator_id` → `user`; `membership`/`contribution.basecamp_id` → `basecamp`.
- `contribution.day` adalah **tanggal kalender WIB**; server menolak `day` di luar 30 hari terakhir sampai hari ini (WIB).
- `contribution`: `hour` 0–23 (WIB), `band` ∈ `green|yellow|red`, `area_cell` = lintang,bujur dibulatkan 2 desimal (≈1 km), unik per `(basecamp_id, day, hour, area_cell, contributor_tag)`; konflik menyimpan band terburuk.
- `contributor_tag = HMAC-SHA256(CONTRIB_SECRET, userId + ":" + day)`. Tidak ada `user_id` di tabel ini.
- **Ambang privasi dihitung per `(basecamp_id, day, hour, area_cell)`**: ≥ 3 tag berbeda. Jangan menghitung tag lintas hari (satu rider punya tag berbeda tiap hari).
- Hapus akun atau tarik persetujuan: hitung ulang tag untuk setiap `select distinct day from contribution`, hapus yang cocok. Untuk hapus akun, kontribusi dulu, lalu user; `session`, `account`, `membership`, dan basecamp yang ia koordinasi ikut terhapus (`on delete cascade`).
- Indeks: `session(userId)`, `account(userId)`, `membership(user_id)`, `contribution(basecamp_id, day)`, `contribution(day, contributor_tag)`.
- Migrasi: file `backend/migrations/NNN_nama.sql`, dijalankan `npm run migrate` di `backend/` (di image: `node src/db/migrate.js`), tercatat di `breathsafe.schema_migrations`.
- Koneksi: **session pooler** (port 5432, IPv4), TLS **terverifikasi** dengan CA Supabase `backend/certs/supabase-ca.crt` (publik, ikut di image): `?sslrootcert=certs/supabase-ca.crt`. Pool maksimum 5. Port 6543 ditolak saat start.
- `search_path` **tidak** bisa diandalkan dari connection string: jalankan `set search_path to breathsafe` pada `pool.on('connect')`, dan tiap migrasi mengawali dengan `set search_path to breathsafe` (atau menulis `breathsafe.` eksplisit).

## 6. Konfigurasi dan credential

| Nama | Rahasia | Disimpan di | Diperoleh dari |
| --- | --- | --- | --- |
| `DATABASE_URL` | ya | `backend/.env` | Supabase → Connect → Session pooler |
| `BETTER_AUTH_SECRET` | ya | `backend/.env` | acak 32 byte, dibuat lokal |
| `CONTRIB_SECRET` | ya | `backend/.env` | acak 32 byte, dibuat lokal. **Jangan diganti** setelah ada data (tag lama tak bisa dihapus) |
| `GOOGLE_CLIENT_ID` | tidak | `backend/.env` | Google Cloud Console → OAuth client (Web) |
| `GOOGLE_CLIENT_SECRET` | ya | `backend/.env` | idem |
| `APP_URL` | tidak | `backend/.env` | `https://breathsafe.web.id` atau `http://localhost:8080` |
| `PORT` | tidak | `backend/.env` | default 3000 |
| `VITE_GOOGLE_MAPS_EMBED_KEY` | tidak (publik) | `deploy/.env` (build arg) | Maps Embed API; batasi referrer + API |
| `TUNNEL_TOKEN` | ya | `deploy/.env` | Cloudflare Zero Trust → Tunnels |

Redirect URI OAuth: `https://breathsafe.web.id/api/auth/callback/google`, `http://localhost:8080/api/auth/callback/google`, `http://localhost:5173/api/auth/callback/google`.

Semua `.env` di-ignore git; yang di-commit hanya `.env.example` tanpa nilai. API berhenti saat start jika variabel wajib kosong atau secret < 32 karakter.

## 7. Cloudflare

| Alat | Dipakai | Pengaturan |
| --- | --- | --- |
| DNS | ya | zone `breathsafe.web.id` |
| Tunnel | ya | public hostname `breathsafe.web.id` → `http://web:8080` |
| SSL/TLS | ya | Always Use HTTPS, minimum TLS 1.2 |
| CDN cache | ya, bawaan | aset ber-hash di-cache lewat header dari nginx; `/api/*` `no-store` + Cache Rule *bypass* |
| WAF / DDoS | ya, bawaan gratis | + 1 rate limiting rule untuk `/api/auth/*` |
| Pages, Workers, R2, D1, KV, Turnstile, Access | tidak | belum ada kebutuhan |

Rocket Loader dan Auto Minify **mati** (merusak CSP/PWA).

## 8. Keamanan

- Header nginx: CSP `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src https://www.google.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(self), bluetooth=(self), camera=(), microphone=()`, HSTS.
- IP klien dari `CF-Connecting-IP`, dipercaya **hanya** dari alamat tetap container `cloudflared` (jaringan compose bersubnet tetap), bukan dari seluruh jaringan Docker. Rate limit nginx untuk `/api/`.
- nginx me-resolve `api` saat runtime (`resolver 127.0.0.11 valid=10s` + variabel upstream); `api` punya healthcheck `/api/health` dan `web` menunggunya.
- Cache: `/assets/*` `public, max-age=31536000, immutable`; `index.html`, `sw.js`, `registerSW.js`, manifest `no-cache, no-transform` (agar Cloudflare tidak menyisipkan script analitik, NF-08); `/api/*` `no-store`.
- Header keamanan ditaruh di satu snippet yang di-`include` di **setiap** `location` yang memakai `add_header` (jika tidak, nginx menggugurkannya).
- Cookie sesi `httpOnly`, `Secure` saat `APP_URL` https, `SameSite=Lax`. better-auth memeriksa origin.
- Body maksimum 64 KB. Validasi `zod`. Query selalu berparameter.
- Container non-root, tanpa secret di image atau layer.
- Log tidak memuat token, cookie, email, atau koordinat.
- **Minimalisasi data login (T-41a, selesai):** `ipAddress`/`userAgent` sesi dan `accessToken`/`refreshToken`/`idToken` Google dikosongkan sebelum disimpan (`databaseHooks`). Yang tersimpan hanya akun (nama, email, foto profil), sesi, basecamp, dan kontribusi pseudonim.

## 9. Kualitas dan pengujian

| Lapis | Alat | Wajib lulus |
| --- | --- | --- |
| Unit | Vitest (`npm test`) | kedua folder: logika domain, env, route |
| Build | `npm run build` | `frontend/` saja (backend tanpa build step) |
| Container | `docker compose build && up` | `curl :8080/` dan `/api/health` = 200 |
| Database | `npm run migrate` | tabel ada; jalankan dua kali tetap sukses |
| Secret | grep bundle `frontend/dist/` dan history git | tidak ada nama/nilai secret |

Tidak ada pengecekan tipe, jadi **test adalah jaring pengaman**: perubahan perilaku disertai test.

Definition of done per task: kriteria terima lulus, perintah uji dijalankan, hasilnya dilaporkan apa adanya.

## 10. Struktur repo

```
frontend/   backend/   deploy/ (nginx, compose, cloudflared)   docs/   design/   assets/
```

Struktur dalam folder mengikuti `Architecture.md`. `compose.yaml` ada di `deploy/`.

## 11. Pembagian tugas tahap ini

| Pelaksana | Folder | Hasil |
| --- | --- | --- |
| Sub-agent Backend | `backend/` | boilerplate, auth, health, migrasi SQL, test |
| Sub-agent Frontend | `frontend/` | boilerplate PWA, token terang/gelap, routing layar kosong, test |
| Sub-agent Infra | `deploy/`, `backend/Dockerfile`, `frontend/Dockerfile`, `.dockerignore` | nginx, compose, uji container |
| agy | baca saja | review TRD, skema, dan konfigurasi |
| Claude utama | `docs/`, git, Supabase | integrasi, verifikasi, commit |

Aturan sub-agent: baca `docs/` dulu; hanya menulis di foldernya; **tidak menjalankan git**; tidak membaca atau mencetak isi `.env`; tidak menambah dependency di luar daftar tanpa alasan tertulis.

## 12. Terbuka

- Host produksi (Mac ini harus menyala terus jika dipakai sebagai host).
- Backup: paket gratis Supabase tanpa backup harian; ekspor berkala sebelum pilot.
- Proyek Supabase gratis dijeda setelah sekitar seminggu tanpa aktivitas.
