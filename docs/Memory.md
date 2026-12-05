# Memory Proyek

Baca file ini dulu, lalu dokumen yang relevan, **sebelum menulis satu baris kode pun**.

Semua dokumen ada di `docs/`; path lain di dalamnya relatif terhadap root repo.

Urutan baca: `Memory.md` → `Tasks.md` → `Requirements.md` → `Architecture.md` → `Flow.md` → `Design.md` → `PRD.md`.

## Aturan wajib

1. Git: author dan committer hanya **rianszzz**. **Tanpa** `Co-Authored-By`, tanpa trailer atau teks tool lain di commit maupun PR.
2. Jangan menyimpan secret di frontend, `VITE_*`, repo, atau log. Semua credential di server.
3. Jangan menulis kode UI sebelum desain di `Design.md` disetujui.
4. Arahan ambigu → tanya Rian dulu.
5. Setiap perubahan diuji; laporkan hasil apa adanya.
6. Jangan push tanpa persetujuan Rian.
7. Jangan commit `*.pdf` (berisi NIM dan foto orang), `reference/`, `.env`.
8. Data simulasi selalu berlabel. Jangan mengklaim hasil uji yang belum dilakukan.

## Fakta proyek

- BreathSafe, tim Mirja Batagor Phd (Universitas Gunadarma), STACK 2026.
- Semifinal: PWA + feed simulasi. Sprint 2: 28 Nov–6 Des 2026. Sprint 3 (jika lolos): 7–16 Des; scope freeze 14 Des; tag awal 16 Des; Final Day 19 Des.
- Fork: `rianszzz/punyaRian` (fork dari `websoftindonesia/breathsafe`), branch `punyaRian`.
- Mockup lama: https://breathsafe-virid.vercel.app

## Keputusan (3 Des 2026)

- Login Google **opsional**; log shift tetap di HP.
- Desain **baru** di FigCraft desktop (bukan plugin Figma, bukan melanjutkan v2).
- History lama repo dibiarkan; hanya commit baru yang harus atas nama rianszzz.
- agy CLI berperan sebagai rekan kerja.
- 4 Des 2026: satu lokasi puncak PM2.5 per shift; peta Google (Maps Embed API) dimuat **setelah diketuk**; key peta publik dan wajib dibatasi.

## Keputusan (4 Des 2026): kode

- Frontend dan backend diubah dari TypeScript ke **JavaScript** (JS/JSX dengan typedef JSDoc singkat). Tidak ada pengecekan tipe dan `tsconfig`; backend tanpa build step (`node src/server.js`; migrasi di image `node src/db/migrate.js`).
- **Tanpa pengecekan tipe, test adalah jaring pengaman**: jalankan `npm test` di `frontend/` dan `backend/` (plus `npm run build` di `frontend/`); perubahan perilaku disertai test.
- Backend: satu modul per fitur menggantikan lapisan routes/services/db.
- Frontend: feature tidak saling mengimpor; bersama di `src/ui` dan `src/domain`, operasi akun di `src/data/account.js` (aturan lengkap di `Architecture.md`).
- Pembaruan PWA: `skipWaiting` + `clientsClaim` disetel eksplisit di `frontend/vite.config.js`.

## Catatan alat

- FigCraft desktop: `/Applications/FigCraft.app/Contents/MacOS/FigCraft --control 7979 [file]`; TCP `127.0.0.1:7979`, satu JSON per baris `{"id","method","params"}`; mulai dari `engine.commands`.
- agy non-interaktif: `agy -p "<prompt>" --print-timeout 10m`.

- Logo resmi: `assets/breathsafe.png` (jangan diubah); yang dipakai desain: `assets/breathsafe-clean.png` (terang) dan `assets/breathsafe-clean-dark.png` (mode gelap). SVG lama dihapus Rian.
- Bangun ulang desain: tutup dokumen di FigCraft, `python3 -B design/build.py`, lalu `python3 -B design/prototype.py`.
- Tautan prototipe desain dibagikan langsung ke tim (tidak dicatat di repo).
- Jangan menyentuh FigCraft saat `build.py` berjalan (±1–2 menit per tema).

## Infrastruktur (4 Des 2026)

- PR tim: https://github.com/websoftindonesia/breathsafe/pull/2 (dari `rianszzz/punyaRian`). Push setelah lulus uji; deploy situs publik hanya dengan izin Rian.
- Sebelum push: tidak boleh ada ID infrastruktur di file yang di-track (catatan lengkap di `docs/Memory.local.md`, di-ignore).

- Kontrak teknis: `docs/TRD.md`. Deploy: Docker Compose (nginx + api) + Cloudflare Tunnel, domain `breathsafe.web.id` (registrar Exabytes; DNS Cloudflare dipasang Rian).
- Supabase: proyek `breathsafe` (Singapura), dipakai sebagai Postgres saja.
- Secret hanya di `backend/.env` dan `deploy/.env`; jangan dibaca ke chat atau dicetak.
- Cloudflare: zone `breathsafe.web.id` (paket Free) dan tunnel `breathsafe`.
- Docker: Colima (`colima start`). `~/.docker/config.json` masih `credsStore: desktop` sisa Docker Desktop; lihat `deploy/README.md`.
- Jalankan: `docker compose -f deploy/compose.yaml up -d --build` → http://localhost:8080 (butuh `GOOGLE_CLIENT_ID/SECRET` di `backend/.env`).

## Utang yang harus dilunasi

- README: isi bagian setup, jelaskan login opsional, **ungkapkan bantuan AI untuk kode dan desain** (diwajibkan deklarasi lomba).
- Fit koreksi RH dengan data sendiri (koefisien awal sudah diverifikasi).
- Uji di HP Android asli: posisi saat diam dan `coords.speed` menentukan apakah prompt masker muncul (T-54).
