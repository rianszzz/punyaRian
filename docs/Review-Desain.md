# Cara tim melihat dan mencoba desain

| Cara | Untuk | Langkah |
| --- | --- | --- |
| Tautan prototipe | Semua orang, HP atau laptop | Buka tautan dari Rian (dibagikan lewat tombol Share di claude.ai) |
| File offline | Tanpa akun, tanpa internet | Kirim `design/prototype.html`, buka dengan Chrome/Safari |
| FigCraft | Yang ingin mengedit | Buka `design/BreathSafe-v3.figcraft` di FigCraft desktop |

## Yang bisa dicoba

1. Welcome (animasi logo) → Onboarding → Mulai Shift. Tombol menu kiri atas membuka menu geser.
2. Ketuk kartu angka untuk ganti hijau → kuning → merah. Di merah, tunggu 4 detik: prompt cek masker muncul sekali per episode.
3. Akhiri Shift → gulir ringkasan → Tampilkan peta → Buka di Maps (membuka Google Maps sungguhan dengan koordinat contoh). Riwayat → Lihat lokasi. Lalu Bagikan → Masuk dengan Google → Setuju & Kirim.
4. Mode gelap: mengikuti HP; ganti lewat tombol "Mode gelap" atau Tampilan di menu geser.
5. Dock bawah: Pantau, Riwayat, Komunitas, Pengaturan. Tombol "Tampilkan area klik" menunjukkan apa saja yang bisa diketuk.

Prototipe ini berisi gambar layar dengan area klik: tidak bisa mengetik, login dan data hanya simulasi, dan petanya gambar contoh. Aturan desain lengkap ada di `Design.md`.

## Format masukan

`[nomor layar] [bagian] masalah → usulan`, contoh: `07 grafik: angka sumbu terlalu kecil → perbesar`.

## Memperbarui prototipe (setelah desain berubah)

FigCraft harus berjalan dengan desain terbuka dan `--control 7979`, lalu:

```bash
python3 -B design/prototype.py
```

Jika memakai tautan, terbitkan ulang file hasilnya.
