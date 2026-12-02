# Design (UI/UX)

Referensi: `reference/UI:UX.jpg`. Desain baru dibuat di **FigCraft desktop**. Kode UI baru ditulis setelah desain disetujui Rian.

File: `design/BreathSafe-v3.figcraft`, ekspor PNG di `design/export/`. Dibangun ulang dengan `design/build.py` (FigCraft harus jalan dengan `--control 7979 --automation-write-root design/`).

## Arah visual

Ambil dari referensi:
- Atas: blok warna besar dan berani, judul besar, bentuk organik, tombol pil hitam, nav gelap melayang.
- Bawah: kartu bento membulat, sapaan + avatar, grafik garis tipis, bottom dock.

## Aturan paling penting: warna band hanya untuk band

Referensi memakai kuning, hijau, dan pink sebagai dekorasi. Di BreathSafe hijau/kuning/merah berarti paparan, jadi **tidak boleh jadi dekorasi**. Dekorasi hanya lavender, biru, dan krem.

## Token

| Token | Nilai | Pakai |
| --- | --- | --- |
| `canvas` | `#FBF6EA` | latar |
| `surface` | `#FFFFFF` | kartu |
| `ink` | `#111111` | teks, dock, tombol utama |
| `ink-muted` | `#55555C` | teks sekunder |
| `lavender` | `#BDB5F2` | hero standby, dekorasi |
| `blue` | `#BFD2F5` | dekorasi, info |
| `band-green` | `#7BD88F` | band hijau |
| `band-yellow` | `#FFD54A` | band kuning |
| `band-red` | `#FF6B6B` | band merah |

Teks di atas warna band selalu `ink`.

- Font: Urbanist (cadangan: system sans). Draf v3 memakai Inter karena unduh font di FigCraft dimatikan. Angka PM2.5 72–96 px; judul 28–32; isi 16; minimal 13.
- Radius: kartu 24, pil 999. Spasi kelipatan 4; margin layar 20.
- **Nested radius konsentris** (wajib): `radius dalam = radius luar − padding − tebal border`, minimum 0.
  CSS: `border-radius: max(0px, calc(var(--r-outer) - var(--pad) - var(--bw)));`
  - Berlaku jika elemen berada di area lengkung sudut induknya (jarak ke sudut < radius luar). Lebih jauh dari itu, radiusnya bebas (token biasa).
  - "Radius luar" pil = setengah tingginya.
  - Pengecualian: layar (bingkai HP), lingkaran/elips, dan glyph ikon < 20 px.
- Frame desain: 390 × 844.
- Mode gelap: tidak di iterasi pertama.

## Prinsip

1. **Terbaca sekilas (≤2 detik):** satu band, satu angka, satu kalimat aksi.
2. Warna + kata + ikon bentuk berbeda (hijau lingkaran, kuning segitiga, merah oktagon).
3. Target sentuh ≥48 px; tombol utama selebar layar, bisa dipakai bersarung tangan.
4. Tidak ada interaksi yang diperlukan saat bergerak.
5. Label **DATA SIMULASI** selalu terlihat.
6. Jangan pernah menulis "aman".

## Layar

| # | Layar | Isi utama |
| --- | --- | --- |
| 01 | Onboarding | Fungsi aplikasi, bukan alat medis, persetujuan lokasi (boleh lewati) |
| 02 | Pantau: standby | Status feed, tombol Mulai Shift |
| 03 | Pantau: hijau | Hero band, angka, aksi, RH, durasi shift |
| 04 | Pantau: kuning | idem |
| 05 | Pantau: merah | idem |
| 06 | Prompt cek masker | Overlay penuh, satu tombol tutup |
| 07 | Ringkasan shift | Grafik PM2.5 per waktu, durasi per band, hotspot |
| 08 | Riwayat | Daftar shift |
| 09a | Komunitas: belum login | Penjelasan login opsional, Masuk dengan Google, gabung kode atau buat basecamp |
| 09 | Bagikan | Login Google, kode basecamp, pratinjau data, setuju |
| 10 | Koordinator | Heatmap jam × band, area, status "data belum cukup" |
| 11 | Pengaturan | Sumber data, izin, hapus data, akun, privasi |

Lokasi ditampilkan sebagai "Area A/B/…" + koordinat sel, **bukan nama jalan** (tanpa reverse geocoding pihak ketiga, NF-08).

Dock (rider): **Pantau · Riwayat · Komunitas · Pengaturan**.

## Salinan teks band

| Band | Judul | Aksi |
| --- | --- | --- |
| Hijau | Paparan lebih rendah | Lanjutkan perjalanan |
| Kuning | Paparan meningkat | Pastikan masker terpasang rapat |
| Merah | Paparan tinggi | Cek masker di titik berhenti aman |
| Prompt | Cek maskermu | Rapatkan. Ganti jika lembap, kotor, atau sudah lama dipakai |

## Status persetujuan

- [x] Draf v3 selesai (3 Des 2026, dibuat agy, direview Claude)
- [ ] Disetujui Rian
