# Requirements

ID dirujuk oleh `Tasks.md`. **[Asumsi]** = tidak ada di proposal.

## Fungsional

### Data dan band
| ID | Requirement | Kriteria terima |
| --- | --- | --- |
| F-01 | Feed simulasi mengirim record format unit: `{pm25, pm10, temp, rh}` per detik **[Asumsi format]**; waktu diisi jam HP | Parser menolak record tidak valid / checksum gagal |
| F-02 | Koreksi kelembapan (Barkjohn dkk. 2021): `0.524 × pm25_cf1 − 0.0862 × rh + 5.75`, minimum 0 | Unit test dengan nilai hitung manual; raw dan corrected sama-sama disimpan |
| F-03 | Rata-rata 1 menit dari nilai terkoreksi | Unit test |
| F-04 | Band dari rata-rata, dibulatkan 1 desimal: hijau ≤15.5, kuning 15.6–55.4, merah ≥55.5 | 15.5→hijau, 15.6→kuning, 55.4→kuning, 55.5→merah |
| F-05 | Semua data simulasi berlabel "DATA SIMULASI" | Terlihat di setiap layar berisi data simulasi |

Koefisien F-02 sudah dicocokkan dengan persamaan 10 paper Barkjohn dkk. (AMT 14, 4617, 2021). Fit-nya memakai rata-rata 24 jam sensor PurpleAir di AS, jadi pemakaian pada data 1 menit dari PMS5003 + AHT20 adalah **ekstrapolasi**, dan **belum di-fit** ke data kita.

Keputusan implementasi (T-30..T-32):
- Menit dihitung dari awal shift dan hanya disimpan jika punya ≥30 sampel; sesudah jeda data, band kembali "mengumpulkan".
- Aplikasi ditutup di tengah shift: saat dibuka lagi shift **diakhiri** pada menit tersimpan terakhir; shift tanpa menit dihapus.
- Berhenti aman: jeda antar-fix >5 dtk mengulang hitungan; prompt yang hilang karena rider bergerak tidak muncul lagi di episode itu.
- Lokasi menit = fix terakhir dalam menit itu (abaikan yang lebih tua dari 15 dtk). Sel hotspot 0,0018° (±200 m), tampilkan koordinatnya **minimal 3 desimal**.
- "Hapus semua" juga menghapus persetujuan.

### Shift
| ID | Requirement | Kriteria terima |
| --- | --- | --- |
| F-10 | Mulai dan akhiri shift tanpa login | Jalan offline |
| F-11 | Simpan di HP (IndexedDB): waktu, PM2.5, PM10, suhu, RH, lokasi (opt-in) | Log bertahan setelah reload |
| F-12 | Lokasi hanya setelah persetujuan eksplisit; bisa dicabut | Ditolak → shift tetap jalan tanpa lokasi |
| F-13 | Ringkasan: puncak per waktu, durasi per band | Cocok dengan data uji |
| F-14 | Hotspot rute: sel grid ±200 m dengan rata-rata tertinggi **[Asumsi]** | Unit test pengelompokan |
| F-15 | Hapus satu shift atau semua data | Data hilang dari IndexedDB |

### Lokasi puncak
| ID | Requirement | Kriteria terima |
| --- | --- | --- |
| F-16 | Satu lokasi puncak per shift: menit dengan rata-rata 1-menit PM2.5 tertinggi (jika seri, yang pertama). Simpan nilai, waktu, lintang, bujur | Unit test: seri, tanpa lokasi, shift kosong |
| F-17 | Ringkasan menampilkan lintang dan bujur (5 desimal). Tanpa lokasi: "Lokasi tidak direkam" | Cocok dengan data uji |
| F-18 | Peta Google (Maps Embed API) **baru dimuat setelah "Tampilkan peta"**, dengan keterangan koordinat dikirim ke Google. Pilihan diingat dan bisa dicabut ("Matikan peta"). Offline: pesan "Peta butuh internet" | Sebelum persetujuan tidak ada request ke Google (cek jaringan) |
| F-19 | "Buka di Maps": `https://www.google.com/maps/search/?api=1&query=<lat>,<lon>` | Membuka aplikasi Maps di Android |
| F-19a | Tiap shift di riwayat bisa dibuka lokasinya ("Lihat lokasi" menuju kartu lokasi di ringkasan shift itu) | E2E |

### Prompt cek masker
| ID | Requirement |
| --- | --- |
| F-20 | "Berhenti aman" = `coords.speed` < 2 km/jam (**≈0,556 m/s**, API memakai m/s) terus-menerus ≥10 detik |
| F-21 | Prompt muncul hanya saat band 1-menit merah **dan** berhenti aman |
| F-22 | Sekali per episode merah (episode selesai saat band keluar dari merah) |
| F-23 | Satu ketukan menutup prompt |
| F-24 | `speed` null atau izin lokasi ditolak → tanpa prompt otomatis |
| F-25 | Kecepatan tidak disimpan |
| F-26 | Teks prompt: cek kerapatan masker; ganti jika lembap, kotor, atau sudah lama dipakai |

### Akun dan komunitas (opsional)
| ID | Requirement |
| --- | --- |
| F-30 | Login Google OAuth, seluruh alur di server |
| F-31 | Koordinator membuat basecamp dan mendapat kode undangan; rider bergabung dengan kode **[Asumsi]** |
| F-32 | Sebelum berbagi, rider melihat **persis** data yang akan dikirim lalu menyetujui |
| F-33 | Payload hanya: tanggal, jam (WIB), sel area ±1 km, band. Tanpa nama, rute, atau nilai mentah |
| F-34 | Koordinator hanya melihat agregat; sel dengan < 3 kontributor disembunyikan **[Asumsi]** |
| F-35 | Rider bisa menarik persetujuan: kontribusinya dihapus dari server |
| F-36 | Logout dan hapus akun |

### Final Day (belum dikerjakan)
| ID | Requirement |
| --- | --- |
| F-40 | Sumber data Web Bluetooth dengan antarmuka yang sama seperti simulator |
| F-41 | Indikator baterai (Could) |

Keputusan implementasi komunitas (T-42):
- Sel di bawah 3 kontributor **tidak dikirim sama sekali** (menampilkan "data belum cukup" per sel akan membocorkan bahwa ada 1–2 orang di sana). Di layar, "tidak ada data" dan "belum cukup" tampil sama.
- Jendela unggah: hari ini − 30 sampai hari ini (WIB). Semua POST/DELETE `/api` wajib `Content-Type: application/json` dan Origin tepercaya.
- Keterbatasan yang harus disebut di teks persetujuan: baris lama tidak dihapus otomatis; hapus akun koordinator menghapus basecamp beserta kontribusi anggota lain; tag pengguna sama di semua basecamp pada hari yang sama.
- Belum ada: keluar basecamp, keluarkan anggota, ganti kode undangan.
- Warna sel heatmap = band **terburuk** yang dilaporkan di sel itu, agar satu paparan tinggi tidak tertutup suara terbanyak (diputuskan Rian, 5 Des 2026). Jumlah per band tetap ada di teks sel.
- Koordinator tidak otomatis menjadi anggota; ada tombol "Ikut berbagi sebagai anggota".

## Non-fungsional

| ID | Requirement |
| --- | --- |
| NF-01 | PWA installable dan jalan offline di Android Chrome |
| NF-02 | **Tidak ada secret di frontend** (bundle, env `VITE_*`, repo). Semua credential rahasia hanya di server. Satu-satunya key di frontend: Maps Embed API key, pengenal publik yang **wajib** dibatasi ke domain aplikasi (HTTP referrer) dan ke Maps Embed API saja |
| NF-03 | Sesi memakai cookie `httpOnly`, `Secure` (produksi), `SameSite=Lax`; token Google tidak pernah sampai ke browser |
| NF-04 | Semua input API divalidasi di server; cek otorisasi di server; rate limit pada endpoint tulis |
| NF-05 | Band tidak hanya dibedakan warna: selalu ada teks dan ikon; kontras WCAG AA; target sentuh ≥48 px |
| NF-06 | Band terbaca ≤2 detik (uji rider) |
| NF-07 | JavaScript dengan typedef JSDoc singkat (tanpa pengecekan tipe); logika domain murni dan teruji |
| NF-09 | Mode terang dan gelap; default mengikuti HP, pilihan manual disimpan. Kontras WCAG AA di keduanya |
| NF-08 | Tidak ada pelacak. Lokasi hanya sampai ke pihak ketiga (Google) atas tindakan rider: "Tampilkan peta" yang diingat (F-18) atau "Buka di Maps" (F-19) |
