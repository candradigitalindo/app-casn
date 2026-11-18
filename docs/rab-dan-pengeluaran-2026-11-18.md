# RAB internal dan pengeluaran operasional SIPP

Rilis 18 November 2026 menambahkan RAB internal per proyek pengadaan dan pencatatan pengeluaran operasional per titik lokasi. RAB menghitung seluruh biaya penyedia, sehingga estimasi laba tidak lagi hanya berasal dari biaya sewa sarpras. Setelah proyek berjalan, pengeluaran yang dicatat di lokasi dibandingkan dengan anggaran RAB per kategori.

## RAB internal

RAB tersedia di **Pengadaan → Proyek & Penawaran → detail proyek → RAB internal & realisasi**. Aksesnya sama dengan modul pengadaan: Super Admin dan Tim Logistik dengan cakupan seluruh lokasi.

| Bagian | Sumber biaya |
| --- | --- |
| A. Sewa sarpras | Alokasi vendor per barang, ditambah baris biaya manual berkategori sewa sarpras. |
| B. Tenaga teknis | Baris honor otomatis per peran, ditambah baris honor manual. |
| C. Operasional & lain-lain | Transportasi, akomodasi, konsumsi, komunikasi, perlengkapan, overhead, dan lain-lain. |

- Harga satuan RAB dinyatakan **per event**: harga harian dikali jumlah hari kegiatan lokasi, sedangkan harga per event dipakai apa adanya. Kolom dasar harga menampilkan asal perhitungannya, misalnya `Rp350.000/hari × 5 hari`.
- Biaya tenaga teknis dan operasional hanya untuk perhitungan internal. Biaya ini tidak menambah nilai penawaran, tidak memakai markup, dan tidak menghitung pajak.
- Estimasi laba sama dengan nilai penawaran dikurangi total RAB. Halaman detail proyek memberi peringatan bila total RAB melebihi penawaran.
- RAB dapat dicetak atau disimpan sebagai PDF lewat browser. **Unduh Excel** menghasilkan sheet Ringkasan dan RAB per lokasi, ditambah sheet Realisasi bila proyek sudah diaktifkan.
- Baris biaya mengikuti aturan alokasi: hanya dapat diubah saat proyek berstatus draf atau penyusunan penawaran. Snapshot versi penawaran ikut menyimpan RAB saat pengajuan.

## Honor tenaga teknis otomatis

Super Admin mengisi **Tarif Honor per Hari** di **Master Data → Tenaga Teknis** untuk koordinator, tenaga IT, elektrikal, dan tenaga sarpras.

Saat lokasi rencana dibuat atau disimpan ulang, sistem membuat satu baris honor untuk setiap peran. Jumlah orang mengikuti master kebutuhan tenaga teknis pada tier kapasitas lokasi. Baris peran dengan jumlah nol dihapus.

Tarif disalin saat baris dibuat. Perubahan tarif master tidak mengubah proyek yang sudah ada, tetapi tarif baris tetap dapat disesuaikan per proyek. Jumlah dan kategori baris otomatis tidak dapat diubah manual. Baris otomatis juga tidak dapat dihapus; isi tarif 0 bila peran tersebut tidak dipakai.

## Pengeluaran operasional

Menu **Pengeluaran** mencatat realisasi biaya per titik lokasi: tanggal, kategori, uraian, jumlah, pemasok opsional, bukti/nota, dan catatan. Bukti diunggah sebagai berkas privat lokasi tersebut dan dibuka melalui tautan bertanda tangan.

| Peran | Akses |
| --- | --- |
| Super Admin, Tim Logistik | Semua lokasi. Melihat anggaran RAB, realisasi, sisa anggaran, dan serapan per kategori. |
| Koordinator Lokasi | Hanya lokasi penugasannya. Dapat mencatat dan mengubah pengeluaran, tetapi tidak melihat anggaran RAB. |
| Peran pengawasan instansi | Tidak memiliki akses. |

Anggaran berasal dari RAB lokasi rencana yang diaktifkan menjadi titik lokasi tersebut. Lokasi yang dibuat di luar proyek pengadaan hanya menampilkan realisasi. Daftar dapat difilter menurut lokasi, kategori, rentang tanggal, dan kata kunci. Hasil filter dapat diunduh sebagai Excel berisi buku pengeluaran dan rekap per kategori. Ekspor dibatasi 20.000 baris.

Titik lokasi yang memiliki catatan pengeluaran tidak dapat dihapus, agar catatan keuangan tetap tersimpan.

## Migrasi dan validasi

Migrasi `20261118021020_rab_cost_lines_location_expenses` menambahkan enum `CostCategory` serta tabel `PersonnelRate`, `ProjectCostLine`, dan `LocationExpense` tanpa mengubah data lama. Lokasi rencana yang sudah ada mendapat baris honor otomatis saat disimpan ulang.

Pengujian yang lulus:

- Backend: 49 skenario, termasuk perhitungan RAB per event, aturan baris honor otomatis, ekspor Excel, realisasi per kategori, cakupan lokasi koordinator, penolakan peran instansi, validasi tanggal, dan penahanan hapus lokasi.
- Frontend: 7 skenario. Typecheck dan lint tidak menghasilkan error maupun warning.
- Berkas Excel dibaca ulang dengan openpyxl, termasuk nilai, format rupiah/persen, sel gabungan, dan nama sheet.
- Uji browser Chromium mencakup tarif honor, dialog biaya proyek, halaman RAB beserta unduhannya, pencatatan pengeluaran dengan unggah dan buka bukti, serta tampilan koordinator. Tidak ada error JavaScript.
