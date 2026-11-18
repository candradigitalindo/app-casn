-- Peran Petugas Registrasi dihapus. Akunnya ikut dihapus: sesi dan notifikasi
-- terhapus bersama akun, referensi opsional menjadi NULL. Bila akun masih tercatat
-- sebagai pembuat data (audit, tiket, BA, dokumen, berkas), migrasi berhenti di sini
-- agar riwayat tidak hilang diam-diam.

-- AlterEnum
BEGIN;
DELETE FROM "User" WHERE "role" = 'REGISTRAR';
CREATE TYPE "UserRole_new" AS ENUM ('SUPER_ADMIN', 'LOGISTICS', 'COORDINATOR', 'TECHNICAL_IT', 'TECHNICAL_ELECTRICAL', 'TECHNICAL_SARPRAS', 'SUPERVISOR', 'PIMPINAN', 'PPK', 'INSPEKTORAT');
ALTER TABLE "User" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");
ALTER TYPE "UserRole" RENAME TO "UserRole_old";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";
DROP TYPE "public"."UserRole_old";
COMMIT;
