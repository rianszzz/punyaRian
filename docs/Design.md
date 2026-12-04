# Design (UI/UX)

Referensi tata letak: `reference/UI:UX.jpg`. Warna dan karakter brand: logo resmi `assets/breathsafe.png`. Desain baru dibuat di **FigCraft desktop**. Kode UI baru ditulis setelah desain disetujui Rian.

File: `design/BreathSafe-v3.figcraft`, ekspor PNG di `design/export/`. Dibangun ulang dengan `design/build.py` (FigCraft harus jalan dengan `--control 7979 --automation-write-root design/`).

## Arah visual

Ambil dari referensi:
- Atas: blok warna besar dan berani, judul besar, bentuk organik, tombol pil hitam, nav gelap melayang.
- Bawah: kartu bento membulat, sapaan + avatar, grafik garis tipis, bottom dock.

## Aturan paling penting: warna band hanya untuk band

Hijau/kuning/merah berarti paparan, jadi **tidak boleh jadi dekorasi**. Dekorasi memakai palet logo (aqua, mist). `brand-leaf` hanya ada di dalam logo agar tidak terbaca sebagai band hijau.

## Token

| Token | Nilai | Pakai |
| --- | --- | --- |
| `canvas` | `#F5F8F7` | latar |
| `surface` | `#FFFFFF` | kartu |
| `ink` | `#0F2A36` | teks |
| `ink-muted` | `#4A5F66` | teks sekunder |
| `brand-navy` | `#14395A` | warna solid navy (teks nama); di tombol, dock, toggle dipakai gradasi di bawah |
| `brand-teal` | `#186060` | awal gradasi, fokus |
| `brand-deep` | `#0C234D` | akhir gradasi |
| `brand-leaf` | `#68A365` | **hanya di dalam logo** |
| `aqua` | `#B5D9DC` | hero standby, item aktif |
| `mist` | `#D3E4EC` | kartu info |
| `band-green` | `#7BD88F` | band hijau |
| `band-yellow` | `#FFD54A` | band kuning |
| `band-red` | `#FF6B6B` | band merah |

Teks di atas warna band selalu `ink`.

- Font: Urbanist (cadangan: system sans). Draf v3 memakai Inter karena unduh font di FigCraft dimatikan. Angka PM2.5 72–96 px; judul 28–32; isi 16; minimal 13.
- Radius: kartu **32**, pil 999. Spasi kelipatan 4; margin layar 20.
- **Nested radius konsentris** (wajib): `radius dalam = radius luar − padding − tebal border`, minimum 0.
  CSS: `border-radius: max(0px, calc(var(--r-outer) - var(--pad) - var(--bw)));`
  - Berlaku jika elemen berada di area lengkung sudut induknya (jarak ke sudut < radius luar). Lebih jauh dari itu, radiusnya bebas (token biasa).
  - "Radius luar" pil = setengah tingginya.
  - Pengecualian: layar (bingkai HP), lingkaran/elips, dan glyph ikon < 20 px.
- Frame desain: 390 × 844.
- Mode gelap: lihat bagian di bawah.

## Mode gelap

Awalnya mengikuti HP (`prefers-color-scheme`); bisa dipaksa lewat **Tampilan: Terang / Gelap** di menu geser, pilihan disimpan di HP.

| Token | Gelap |
| --- | --- |
| `canvas` | `#0B151B` |
| `surface` | `#15232C` |
| `ink` | `#EAF3F3` |
| `ink-muted` | `#9FB4BA` |
| `aqua` | `#1E4A52` |
| `mist` | `#1D3341` |
| border | `#2A3D47` |
| gradasi brand | `#1F7A78` → `#1F4E7A` |

- Warna band **sama** di kedua tema; teks di atasnya tetap gelap. Isi di atas warna band atau di atas tombol/dock brand tidak diwarnai ulang.
- Ikon band di kartu gelap: bentuk berwarna band, tanda gelap.
- Logo tampil langsung di latar gelap, **tanpa alas putih**, memakai varian terang `assets/breathsafe-clean-dark.png` (hue sama; lightness HLS = 0,36 + 0,5 × asli; saturasi × 0,85). Disetujui Rian 4 Des 2026. Mode terang tetap logo resmi.
- Ekspor gelap: `design/export/dark/`. Lembar token hanya versi terang.

## Logo, welcome, dan menu geser

- Sumber: `assets/breathsafe.png` (resmi, tidak diubah). Desain memakai `assets/breathsafe-clean.png`: garis neon dan debu piksel dibuang, dipangkas, tinggi 720 px.
- **Gradasi brand:** `linear-gradient(90deg, #186060, #0C234D)` untuk tombol utama, dock, dan toggle; hero onboarding/standby bergradasi aqua → mist. Teks putih di atas gradasi navy.
- Logo muncul di welcome screen, menu geser, dan pil onboarding.
- **Welcome:** logo + nama tersingkap dari kiri ke kanan, 1,2 dtk setelah jeda 0,2 dtk, lalu lanjut otomatis (total ±2,4 dtk). Ketuk untuk melewati. `prefers-reduced-motion`: tanpa animasi.
  CSS: `from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0) }`, easing `cubic-bezier(.65,0,.35,1)`.
- **Menu geser:** dibuka dari tombol menu kiri atas (visual 40 px, area ketuk ≥48 px). Lebar 300 px. Isi: Pantau, Riwayat, Komunitas, Koordinator, Pengaturan. Ditutup dengan ketuk area gelap. Dock bawah tetap ada. Item Koordinator hanya untuk koordinator.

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
| 00w | Welcome | Logo + nama, animasi sapuan kiri→kanan |
| 01 | Onboarding | Fungsi aplikasi, bukan alat medis, persetujuan lokasi (boleh lewati) |
| 02 | Pantau: standby | Status feed, tombol Mulai Shift |
| 03 | Pantau: hijau | Hero band, angka, aksi, RH, durasi shift |
| 04 | Pantau: kuning | idem |
| 05 | Pantau: merah | idem |
| 06 | Prompt cek masker | Overlay penuh, satu tombol tutup |
| 07 | Ringkasan shift (bisa digulir) | Grafik PM2.5, **lokasi puncak** (lintang, bujur, Tampilkan peta, Buka di Maps), durasi per band, hotspot |
| 07b | Ringkasan, peta dimuat | Peta Google di kartu lokasi, Matikan peta |
| 08 | Riwayat | Daftar shift; koordinat puncak dan "Lihat lokasi", atau "Lokasi tidak direkam" |
| 09a | Komunitas: belum login | Penjelasan login opsional, Masuk dengan Google, gabung kode atau buat basecamp |
| 09 | Bagikan | Login Google, kode basecamp, pratinjau data, setuju |
| 10 | Koordinator | Heatmap jam × band, area, status "data belum cukup" |
| 11 | Pengaturan | Sumber data, izin, hapus data, akun, privasi |
| 12 | Menu geser | Logo dan navigasi samping |

Hotspot dan komunitas ditampilkan sebagai "Area A/B/…" + koordinat sel, **bukan nama jalan** (tanpa reverse geocoding). Koordinat tepat hanya untuk lokasi puncak milik rider sendiri.

Peta di desain hanyalah gambar contoh; aplikasi memakai Google Maps Embed.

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
- [x] Disetujui tim (4 Des 2026)
