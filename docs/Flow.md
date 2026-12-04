# Flow

## 1. Alur utama

```mermaid
flowchart TD
  A[Buka PWA] --> W[Welcome: sapuan logo] --> B{Sudah onboarding?}
  B -- belum --> O[Penjelasan + persetujuan lokasi opsional]
  B -- sudah --> L
  O --> L[Pantau: standby]
  L --> C[Hubungkan feed: simulasi / Bluetooth]
  C --> M[Mulai shift]
  M --> R[Band live + log per menit]
  R --> E[Akhiri shift]
  E --> S[Ringkasan privat: puncak, durasi band, hotspot]
  S --> H{Bagikan?}
  H -- tidak --> L
  H -- ya --> SH[Alur berbagi]
```

## 2. Pipeline pembacaan

```mermaid
flowchart LR
  F[Record 1 Hz] --> V{Valid?}
  V -- tidak --> X[Buang]
  V -- ya --> K[Koreksi RH] --> AVG[Rata-rata 1 menit] --> BD[Bulatkan 1 desimal] --> Band[Hijau / Kuning / Merah]
  Band --> UI[Layar]
  Band --> LOG[(IndexedDB)]
  Band --> MC[Cek prompt masker]
```

Sebelum menit pertama genap, tampilkan "Mengumpulkan data…", bukan band. **[Asumsi]**
Di unit fisik (Final Day) koreksi dan rata-rata dilakukan di device sebelum LED menyala.

## 3. Prompt cek masker

```mermaid
stateDiagram-v2
  [*] --> Normal
  Normal --> EpisodeMerah: band = merah
  EpisodeMerah --> Prompt: kecepatan < 2 km/jam selama 10 dtk
  Prompt --> SudahDiingatkan: ketuk tutup
  EpisodeMerah --> Normal: band bukan merah
  SudahDiingatkan --> Normal: band bukan merah
  Prompt --> Normal: band bukan merah
```

Kecepatan tidak tersedia atau izin ditolak: tidak pernah masuk `Prompt`.
Rider mulai bergerak saat prompt tampil: prompt disembunyikan. **[Asumsi]**

## 3a. Lokasi puncak dan peta

```mermaid
flowchart TD
  A[Buka ringkasan atau Lihat lokasi] --> B{Lokasi puncak ada?}
  B -- tidak --> N[Lokasi tidak direkam]
  B -- ya --> C[Tampilkan lintang dan bujur]
  C --> D{Sudah setuju peta?}
  D -- ya --> M[Muat Google Maps]
  D -- belum --> T[Tombol Tampilkan peta] -- ketuk --> M
  M -- Matikan peta --> T
  C --> O[Buka di Maps] --> G[Aplikasi Google Maps]
```

## 4. Login Google (server-side)

```mermaid
sequenceDiagram
  participant B as PWA
  participant S as Backend
  participant G as Google
  B->>S: mulai sign-in
  S-->>B: redirect ke Google (state + PKCE)
  B->>G: persetujuan
  G-->>S: callback + code
  S->>G: tukar code (client secret hanya di server)
  G-->>S: identitas
  S-->>B: cookie sesi httpOnly
```

## 5. Berbagi ringkasan

```mermaid
flowchart TD
  A[Ketuk Bagikan] --> B{Login?}
  B -- tidak --> G[Login Google] --> C
  B -- ya --> C{Anggota basecamp?}
  C -- tidak --> J[Masukkan kode undangan] --> P
  C -- ya --> P[Pratinjau: tanggal, jam, area ±1 km, band]
  P --> K{Setuju?}
  K -- tidak --> Z[Tidak ada yang dikirim]
  K -- ya --> POST[POST /api/contributions]
```

Menit tanpa lokasi tidak ikut dibagikan.
Offline: tampilkan gagal dan tombol coba lagi; tidak ada antrean otomatis di belakang layar.

## 6. Koordinator

Login → pilih basecamp → heatmap jam × band dan daftar area. Sel dengan < 3 kontributor tampil "data belum cukup". Tidak ada tampilan per individu.
