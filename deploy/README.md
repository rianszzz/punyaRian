# Deploy BreathSafe

Tiga container: `web` (nginx + PWA), `api`, `cloudflared` (hanya profil `tunnel`). Semua perintah dijalankan dari **root repo**.

## Prasyarat

Docker dengan `docker compose` dan `buildx`. Di Mac dengan Colima:

```sh
brew install colima docker docker-compose docker-buildx
colima start --cpu 2 --memory 4
docker compose version && docker buildx version
```

Jika `docker compose` tidak dikenali, ikuti petunjuk "Caveats" dari `brew info docker-compose` (menambah `cliPluginsExtraDirs` di `~/.docker/config.json`).

Jika build gagal dengan `docker-credential-desktop: executable file not found`, itu sisa Docker Desktop: hapus baris `"credsStore": "desktop"` di `~/.docker/config.json`.

## Konfigurasi

```sh
cp -n backend/.env.example backend/.env   # isi nilainya; wajib
cp -n deploy/.env.example deploy/.env     # key peta dan token tunnel
```

- Lokal lewat Docker: `APP_URL=http://localhost:8080`. Lewat tunnel: `APP_URL=https://breathsafe.web.id`.
- `DATABASE_URL` Supabase diakhiri `?sslrootcert=certs/supabase-ca.crt`. CA publik itu ada di `backend/certs/` dan ikut di image `api`, jadi path yang sama berlaku lokal dan di container.
- Nilai yang mengandung `$` harus diapit kutip tunggal, jika tidak Compose menginterpolasinya.
- `VITE_GOOGLE_MAPS_EMBED_KEY` dipakai saat **build**; setelah diubah, build ulang `web`. Key ini publik: batasi ke referrer aplikasi dan Maps Embed API.
- `docker compose config` mencetak isi `backend/.env`. Pakai `config --quiet`, jangan bagikan keluarannya.

## Jalankan lokal

```sh
docker compose -f deploy/compose.yaml up -d --build
docker compose -f deploy/compose.yaml ps
curl -sI http://localhost:8080/
curl -s  http://localhost:8080/api/health        # {"status":"ok"}
curl -s  http://localhost:8080/api/health/ready  # butuh database
docker compose -f deploy/compose.yaml logs -f web api
docker compose -f deploy/compose.yaml down
```

Port hanya dibuka di `127.0.0.1:8080`.

## Migrasi database

```sh
docker compose -f deploy/compose.yaml build api
docker compose -f deploy/compose.yaml run --rm api node dist/db/migrate.js
```

Di image produksi tidak ada `tsx`, jadi **bukan** `npm run migrate` (itu untuk pengembangan di `backend/`). Aman dijalankan ulang.

## Menyalakan tunnel

Isi `TUNNEL_TOKEN` di `deploy/.env` (langkah 3 di bawah), set `APP_URL=https://breathsafe.web.id`, lalu:

```sh
docker compose -f deploy/compose.yaml --profile tunnel up -d --build
docker compose -f deploy/compose.yaml --profile tunnel logs -f cloudflared
docker compose -f deploy/compose.yaml --profile tunnel down      # mematikan
```

Situs hanya hidup selama Mac menyala, tidak tidur, dan Colima berjalan.

## Cloudflare: breathsafe.web.id

Nama menu diambil dari dokumentasi Cloudflare (Des 2026) dan **belum dicoba di akun ini**; dashboard sering berubah. Yang bertanda **[belum pasti]** perlu dicek sendiri.

**1. Tambah zone.** Dashboard → **Domains** → **Onboard a domain** → `breathsafe.web.id` → paket Free. Periksa record DNS hasil pindaian: hapus `A`/`AAAA`/`CNAME` di apex (halaman parkir) agar tidak bentrok dengan tunnel; pertahankan `MX`/`TXT` jika dipakai. Catat dua nameserver dari Cloudflare.

**2. Ganti nameserver di Exabytes.** Matikan DNSSEC dulu jika aktif, lalu ganti nameserver domain dengan dua nameserver tadi. **[belum pasti]** nama menu di client area Exabytes; juga apakah `.web.id` yang baru didaftarkan masih menunggu verifikasi dokumen (selesaikan dulu jika ya). Tunggu sampai zone berstatus **Active**:

```sh
dig +short NS breathsafe.web.id
```

**3. Buat tunnel.** **Networking** → **Tunnels** → **Create Tunnel** → nama `breathsafe`. Dari perintah instalasi yang ditampilkan, salin **tokennya saja** ke `TUNNEL_TOKEN`. **Jangan jalankan perintah instalasinya di Mac** (container yang memakai token; `~/.cloudflared` milik proyek lain). Nyalakan tunnel (bagian di atas) dan pastikan status **Healthy**. **[belum pasti]** di sebagian akun menunya masih di Zero Trust → Networks.

**4. Public hostname.** Pilih tunnel → **Routes** → **Add route** → **Published application**. Hostname: domain `breathsafe.web.id`, subdomain kosong. Service URL: `http://web:8080`. (UI lama: tab **Public Hostname**, Type `HTTP`, URL `web:8080`.)

**5. SSL/TLS.**
- **SSL/TLS → Overview**: mode enkripsi jangan **Off** (pilih **Full (strict)**).
- **SSL/TLS → Edge Certificates**: nyalakan **Always Use HTTPS**; **Minimum TLS Version** = 1.2.

**6. Cache.**
- **Caching → Cache Rules → Create rule**: *Custom filter expression*, URI Path *starts with* `/api/` → **Bypass cache** → **Deploy**.
- **Caching → Configuration → Browser Cache TTL**: **Respect Existing Headers** (agar `sw.js` tetap `no-cache`).

**7. Rate limiting (1 rule gratis).** **Security → Security rules → Create rule → Rate limiting rules**: URI Path *starts with* `/api/auth/`, dihitung per IP, 20 request per 10 detik, aksi **Block**, durasi 10 detik, **Deploy**. Angka 20 adalah usulan awal.

**8. Matikan penyisip skrip.**
- **Speed → Settings → Content Optimization → Rocket Loader**: **Off**.
- Auto Minify sudah dihapus Cloudflare; jika opsinya masih terlihat, matikan.
- **[belum pasti]** letak menu: biarkan **Web Analytics** (injeksi otomatis) dan **Bot Fight Mode** mati; keduanya menyisipkan skrip yang ditolak CSP.

**9. Cek.** Daftarkan redirect URI `https://breathsafe.web.id/api/auth/callback/google` di Google Cloud Console, lalu:

```sh
curl -sI http://breathsafe.web.id/                  # redirect ke https
curl -sI https://breathsafe.web.id/                 # header keamanan, cache-control: no-cache
curl -sI https://breathsafe.web.id/api/health       # cache-control: no-store
docker compose -f deploy/compose.yaml logs web      # IP pengunjung, bukan 172.30.57.10
```

## Catatan nginx

- `set_real_ip_from 172.30.57.10` harus sama dengan IP `cloudflared` di `compose.yaml`. Jika subnet `172.30.57.0/24` bentrok, ubah keduanya.
- Access log hanya berisi path (tanpa query). `error_log` server dibatasi `crit` karena pesan error nginx mengutip query (termasuk kode OAuth); untuk melacak 502, lihat log `api` dan status di access log.
