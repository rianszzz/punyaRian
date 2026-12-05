# Tasks

Status: `[ ]` belum · `[~]` berjalan · `[x]` selesai dan diuji.
Task selesai hanya jika kriteria terima lulus dan test dijalankan.

## Fase 0 — Persiapan

- [x] T-00 Baca proposal, referensi, repo; tulis 7 dokumen
- [x] T-01 Git: folder kerja terhubung ke fork, branch `punyaRian`, `.gitignore` · *utama*

## Fase 1 — Desain (gerbang)

- [x] T-10 Buat 12 layar + lembar token di FigCraft sesuai `Design.md` · *agy*
- [x] T-11 Review: kontras, target sentuh, label simulasi, warna band tidak dipakai dekorasi · *utama*
- [x] T-12 **Desain disetujui tim** (4 Des 2026) · *Rian*

**Tidak ada kode sebelum T-12.**

## Fase 2 — Fondasi

- [x] T-15 `docs/TRD.md`, direview agy · *utama*
- [x] T-16 Proyek Supabase `breathsafe` (Singapura, Data API mati), `backend/.env`, migrasi diterapkan · *utama*
- [x] T-17 Dockerfile, nginx, compose, Cloudflare Tunnel (uji lokal lulus; tunnel belum dinyalakan) · *agen Infra*
- [x] T-18 Cloudflare: zone (Free), tunnel `breathsafe`, route `http://web:8080`, HTTPS, TLS 1.2, cache bypass `/api/`, rate limit `/api/auth/`, `deploy/.env` · *utama*
- [x] T-18a Rian: ganti nameserver di Exabytes ke `chan.ns.cloudflare.com` dan `kareem.ns.cloudflare.com` · *Rian*
- [x] T-18b Situs publik aktif (4 Des): `APP_URL=https://breathsafe.web.id`; HTTPS, header, cache, IP, origin, rate limit, dan redirect OAuth teruji · *utama*

- [x] T-20 Boilerplate `frontend/` (Vite, React, Vitest, PWA) sesuai `Architecture.md` · *agen FE* · build + test lulus
- [x] T-21 Boilerplate `backend/` (Hono, Vitest, validasi env, `.env.example`) · *agen BE* · gagal start jika env kurang

T-20 dan T-21 awalnya TypeScript; sejak 4 Des 2026 JavaScript (lihat `Memory.md`).

## Fase 3 — Fitur rider (paralel setelah T-20)

- [x] T-30 `domain/`: koreksi, rata-rata, band (F-01..F-04) · *agen Domain* · test nilai batas
- [x] T-31 `domain/`: berhenti aman dan episode merah (F-20..F-25) · *agen Domain*
- [x] T-32 `data/`: simulator feed + IndexedDB (F-10..F-12, F-15) · *agen Data*
- [x] T-33 Token dan komponen `ui/` dari desain · *agen UI*
- [x] T-34a Layar tetap menyala (Wake Lock) selama shift, agar perekaman tidak terhenti · *agen UI*
- [x] T-34 Layar Pantau + prompt masker (F-05, F-21..F-26) · *agen UI*
- [x] T-35 Ringkasan, hotspot, riwayat (F-13, F-14) · *agen UI*
- [x] T-37 Lokasi puncak, peta dengan persetujuan, buka di Maps (F-16..F-19a) · *agen Domain + UI* · test: tanpa request ke Google sebelum setuju
- [ ] T-38 Rian membuat Maps Embed API key (billing aktif, batasi referrer + API) · *Rian*
- [x] T-36 Onboarding dan pengaturan (F-12, F-15) · *agen UI*

## Fase 4 — Akun dan komunitas

- [ ] T-40 Rian membuat OAuth Client di Google Cloud Console, isi `backend/.env` · *Rian* (secret tidak dikirim lewat chat)
- [x] T-41 Auth better-auth + Google, cookie sesi (F-30, F-36, NF-03) · *agen BE*
- [x] T-41a Privasi: IP, user-agent, dan token Google tidak disimpan (test `backend/test/privacy.test.js`) · *utama*
- [x] T-41b Welcome tidak diputar ulang setelah redirect OAuth · *agen FE*
- [x] T-42 Basecamp, kontribusi, agregasi ambang 3 (F-31..F-35, NF-04) · *agen BE* · test otorisasi dan ambang
- [x] T-43 Login, bagikan, dan koordinator · *agen FE*
- [ ] T-44 Tandai kontribusi simulasi di server (kolom `simulated`) sebelum data sensor asli dibagikan · *agen BE*

## Fase 5 — Verifikasi

- [~] T-50 E2E alur shift di viewport Android; log bertahan setelah reload · *agen QA*
- [~] T-51 Review keamanan: scan secret di bundle dan history, authz, validasi · *agen Security*
- [~] T-52 Review kedua kode · *agy* — server dan layar rider selesai (tanpa temuan); layar komunitas belum
- [ ] T-53 README: setup, login opsional, pengungkapan bantuan AI · *utama*
- [x] T-18c Fitur rider dan komunitas di-deploy ke breathsafe.web.id; alur rider, offline, CSRF, dan redirect Google teruji (4 Des) · *utama*
- [ ] T-54 Uji di HP Android Chrome asli · *Rian/Mirza* — wajib cek: (1) `coords.speed` dan posisi saat diam (prompt masker), (2) lokasi puncak terekam saat berhenti (posisi >15 dtk dibuang), (3) layar tetap menyala, (4) "Buka di Maps"
- [x] T-55 Deploy perbaikan pembaruan PWA (`skipWaiting` + `clientsClaim`): di-deploy 5 Des, pengunjung lama mendapat versi baru pada muat ulang kedua
- [x] T-56 Deploy refactor (JavaScript, modul backend per fitur, lapisan frontend) dan warna sel koordinator: di-deploy 5 Des

## Fase 6 — Final Day (hanya jika lolos)

- [ ] T-60 Feed Web Bluetooth (F-40) · [ ] T-61 Firmware nRF52840 · [ ] T-62 Uji referensi dan runtime · [ ] T-63 Indikator baterai
