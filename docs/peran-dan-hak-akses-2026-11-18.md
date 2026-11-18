# Peran dan hak akses SIPP

Rilis 18 November 2026 menyelaraskan hak akses setiap peran dengan fungsinya. Pembatasan berlaku di API, bukan hanya di menu, sehingga peran yang tidak berwenang menerima 403 meskipun memanggil endpoint secara langsung.

## Matriks peran

| Peran | Cakupan | Akses |
| --- | --- | --- |
| Super Admin | Semua lokasi | Semua menu, termasuk Pengguna, Master Data, Operasional Sistem, dan log audit. |
| Tim Logistik | Semua lokasi | Pengadaan dan RAB, vendor dan harga, logistik, titik lokasi, tenaga teknis, dokumen, pengeluaran beserta anggaran RAB, dan laporan. |
| Koordinator Lokasi | Wajib satu titik lokasi | Titik lokasi, tahapan, berita acara, instalasi, insiden, tenaga teknis dan presensi, dokumen, penerimaan logistik, pengeluaran tanpa anggaran RAB, dan laporan lokasinya. |
| Tenaga Teknis IT, Elektrikal, Sarpras | Satu lokasi atau lintas lokasi | Memperbarui progres instalasi dan menangani tiket insiden: status, catatan, eskalasi, dan foto. |
| Pengawas Lapangan | Semua lokasi | Melihat data lapangan dan laporan, menyetujui atau menolak berita acara, dan membuat tiket. |
| Pimpinan, PPK, Inspektorat | Semua lokasi | Melihat data lapangan dan laporan, serta membuat tiket. |

Peran instansi tidak dapat membuka data keuangan internal: pengadaan, RAB, harga vendor, dan pengeluaran. Scan KTP tenaga teknis hanya dikirim server kepada Super Admin, Tim Logistik, dan Koordinator; pas foto terlihat oleh semua peran yang dapat membuka data tenaga teknis. Persetujuan BA tetap hanya untuk Pengawas Lapangan dan Super Admin, dan log audit tetap hanya untuk Super Admin.

## Perubahan

| Area | Sebelumnya | Sekarang |
| --- | --- | --- |
| Petugas Registrasi | Peran tersedia dan dapat menulis di semua modul lapangan. | Peran dihapus. Migrasi `20261118042006_remove_registrar_role` menghapus akun dengan peran ini beserta sesi dan notifikasinya. |
| Data lapangan | Tenaga teknis dapat mengubah tahapan, BA, dokumen, data personel dan presensi, serta menugaskan dan menghapus tiket. | Hanya Super Admin, Tim Logistik, dan Koordinator (`FIELD_MANAGER_ROLES`). Tenaga teknis tetap memperbarui instalasi dan menangani tiket (`OPERATIONAL_ROLES`). |
| Harga vendor | Katalog harga dan perbandingan harga dapat dibaca semua peran. | Hanya Super Admin dan Tim Logistik. Daftar vendor tanpa harga juga terbuka untuk Koordinator karena dipakai di form pengeluaran. |
| Detail pengguna | `GET /users/:id` dapat dibaca semua peran. | Hanya Super Admin. |
| Lokasi koordinator | Opsional; koordinator tanpa lokasi berlaku untuk semua titik. | Wajib saat akun dibuat, diubah, atau diaktifkan kembali. Akun lama tanpa lokasi ditolak saat login dengan pesan agar menghubungi Super Admin. |
| Menu | Tim Logistik tidak memiliki menu Titik Lokasi dan Laporan; Koordinator tidak memiliki menu Laporan. | Kedua menu ditambahkan sesuai izin API yang sudah ada. |
| Form pengguna | Memilih "tanpa lokasi" saat mengedit tidak melepas penugasan lama. | Penugasan dilepas; untuk Koordinator opsi tersebut disembunyikan. |
| Tenaga Teknis | Data pribadi tanpa foto dan KTP. | Ditambah pas foto (JPG/PNG/WEBP) dan file KTP (PDF/gambar) sebagai berkas privat bertanda tangan. Migrasi `20261118071249_personnel_photo_ktp` bersifat aditif. |
| Panduan | Belum memuat modul baru. | Ditambah Pengeluaran, Pengadaan & RAB, Vendor & Perbandingan Harga, Master Data, Notifikasi & Akun, dan Operasional Sistem; daftar peran disesuaikan. |

## Validasi

- Backend: 51 skenario lulus. Skenario baru memeriksa batas tenaga teknis, harga vendor per peran, detail akun, kewajiban lokasi koordinator, pelepasan lokasi tenaga teknis, penolakan login dan aktivasi koordinator tanpa lokasi, serta pas foto dan KTP tenaga teknis (validasi tipe file, KTP tersembunyi bagi peran instansi, dan penyimpanan URL kanonik).
- Migrasi diuji pada database sementara berisi akun Petugas Registrasi: akun terhapus, riwayat login menjadi NULL, dan enum peran diperbarui.
- Frontend: 7 skenario, typecheck, lint, dan build lulus.
- Uji browser Chromium: menu Tim Logistik dan tenaga teknis, tombol hapus tiket, form koordinator, Panduan, dan pesan login koordinator tanpa lokasi. Tidak ada error JavaScript.
