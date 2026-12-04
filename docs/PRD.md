# BreathSafe — Product Requirements Document

Sumber: proposal semifinal STACK 2026 (GDGoC ITB), tim Mirja Batagor Phd, Case 2 *Stronger Communities and Everyday Services*.
Tanda **[Asumsi]** = tidak ada di proposal; keputusan kita, boleh diubah.

## 1. Masalah

Pengemudi ojol (±7 juta di Indonesia) berkendara 5–10 jam per hari di tengah PM2.5 tepi jalan. Tidak ada yang memberi tahu, tepat saat dibutuhkan, bahwa udara di depan wajahnya memburuk dan maskernya perlu dicek. Data publik hanya berasal dari stasiun atap yang tetap.

Bukti: 71,6% dari 81 pengemudi Jakarta melaporkan keluhan kesehatan; 6 wawancara; survei N=45 (56% tidak pernah mengecek kualitas udara). Keterbatasan: sampel kecil, laporan mandiri, tidak membuktikan sebab-akibat.

## 2. Pengguna

| Pengguna | Deskripsi |
| --- | --- |
| Utama | Pengemudi ojol Jabodetabek dengan shift panjang |
| Sekunder | Mahasiswa-pekerja di Tanjung Priok |
| Pendukung | Koordinator basecamp (hanya melihat ringkasan gabungan) |

Persona "Budi", 34: 8–10 jam per hari, memakai KF94 atau buff kain, ragu masker masih berfungsi saat basah keringat, tidak pernah mengecek aplikasi kualitas udara.

**Sukses bagi Budi:** dalam hitungan detik tahu apakah lanjut atau cek masker di pemberhentian berikutnya, dan setelah kerja melihat jam serta ruas jalan terburuk.

## 3. Kebutuhan

| ID | Kebutuhan | Jawaban produk |
| --- | --- | --- |
| N1 | Tahu kapan udara di wajah paling buruk | Sampling dekat wajah, 3 band LED |
| N2 | Tahu kapan masker perlu dicek | Prompt cek masker saat berhenti aman |
| N3 | Lihat jam dan rute terburuk | Ringkasan shift privat, ringkasan komunitas opt-in |
| N4 | Nyaman dengan helm, murah, jarang dicas | Unit clip ringan, baterai di pinggang, unit milik basecamp |

## 4. Ruang lingkup

**Semifinal (repo ini):** Android PWA dengan feed Bluetooth **simulasi** berformat record unit rencana.
**Final Day (jika terpilih, 19 Des 2026):** unit clip (PMS5003, blower, AHT20, LED, nRF52840) tersambung ke PWA yang sama.

| Prioritas | Fitur |
| --- | --- |
| Must | Band PM2.5 live; log shift; koreksi kelembapan; stream Bluetooth (simulasi dulu) |
| Should | Prompt cek masker; ringkasan shift + hotspot rute; ringkasan komunitas anonim opt-in |
| Could | Indikator baterai |
| Won't | Diagnosis, iOS, sensor gas, sinkronisasi log pribadi ke cloud |

### Perubahan terhadap proposal (disetujui 3 Des 2026)

Proposal menulis *"Won't: cloud accounts"*. Kita menambah **login Google opsional**:
- Monitor, log, dan ringkasan shift **tidak butuh akun**; datanya tetap di HP.
- Login hanya untuk (a) membagikan ringkasan anonim ke basecamp, (b) dashboard koordinator.

README repo harus menjelaskan perubahan ini.

**[Asumsi]** Bahasa UI: Indonesia (proposal menaruhnya di *Could*; target pengguna orang Indonesia dan biayanya kecil jika dari awal).

## 5. Perjalanan pengguna

1. Jepit unit dekat masker, nyalakan.
2. Unit mengambil sampel, mengoreksi kelembapan, merata-rata 1 menit, menyalakan satu LED.
3. Rider membaca band lalu bertindak; HP mencatat waktu, PM2.5, kelembapan, lokasi (opsional).
4. Setelah shift: buka ringkasan privat (puncak per waktu, **lokasi puncak**: lintang, bujur, peta Google, buka di Maps; hotspot rute). Riwayat juga membuka lokasi puncak tiap shift.
5. (Opsional) Bagikan ringkasan anonim ke koordinator basecamp.

## 6. Band

| Band | PM2.5 (µg/m³, dibulatkan 1 desimal) | Arti | Aksi |
| --- | --- | --- | --- |
| Hijau | ≤ 15,5 | Paparan lebih rendah | Lanjutkan |
| Kuning | 15,6 – 55,4 | Meningkat | Pastikan masker terpasang rapat |
| Merah | ≥ 55,5 | Tinggi | Di titik berhenti aman, cek masker; puncak dicatat |

Mengikuti kategori ISPU. Hijau **bukan** "aman". Breakpoint ISPU adalah rata-rata 24 jam, jadi pada data 1 menit hanya alat bantu kesadaran, bukan klasifikasi kesehatan.

## 7. Target terukur (rencana, belum hasil)

| Metrik | Target |
| --- | --- |
| Alur shift lengkap di Android Chrome (simulasi) | Semua langkah lulus; log bertahan setelah reload |
| Nilai batas 15.5 / 15.6 / 55.4 / 55.5 | Band benar semua |
| Waktu dari merah ke cek masker | 10 detik |
| Rider membuka ringkasan setelah shift | 67% |
| Sel hotspot ditemukan per shift | 3 |
| Akurasi terhadap stasiun DKI_PM25_21 (Final Day) | R² ≥ 0,80; bias ±10 µg/m³ |

## 8. Batasan dan etika

- Bukan alat medis; tidak menggantikan monitor referensi.
- Semua data dan layar simulasi **wajib diberi label**.
- UU PDP No. 27/2022: persetujuan sebelum lokasi dan berbagi; tujuan terbatas.
- Lokasi puncak disimpan di HP. Koordinatnya baru dikirim ke Google jika rider memuat peta atau membuka Maps (disetujui 4 Des 2026). Ini harus disebut di README dan teks persetujuan. Koordinat tepat **tidak pernah** ikut ringkasan komunitas.
- Deklarasi lomba mewajibkan **pengungkapan bantuan AI** (termasuk bantuan kode) di README.

## 9. Risiko

| Risiko | Mitigasi |
| --- | --- |
| Bias kelembapan | Fit koreksi dengan data sendiri |
| Alert fatigue (hari buruk sering merah) | Prompt hanya sekali per episode merah; amati di uji rider |
| Hardware terlambat | Dev board + feed rekaman berlabel simulasi |
| Koordinator bisa menebak individu | **[Asumsi]** Data hanya tampil jika ≥ 3 kontributor |
