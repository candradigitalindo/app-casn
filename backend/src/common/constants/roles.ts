import { UserRole } from '@prisma/client';

// Pengelola data lapangan: tahapan, berita acara, dokumen, tenaga teknis dan
// presensi, serta penugasan dan penghapusan tiket.
export const FIELD_MANAGER_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.LOGISTICS,
  UserRole.COORDINATOR,
] as const;

// Tenaga teknis hanya memperbarui instalasi dan menangani tiket insiden.
// Role pengawasan dapat membuat tiket, tetapi tidak mengubah data operasional.
export const OPERATIONAL_ROLES = [
  ...FIELD_MANAGER_ROLES,
  UserRole.TECHNICAL_IT,
  UserRole.TECHNICAL_ELECTRICAL,
  UserRole.TECHNICAL_SARPRAS,
] as const;
