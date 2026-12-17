'use client';

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { useAuthStore } from "@/lib/stores/auth";
import { canAccessPath } from "@/components/app-sidebar";
import { UserRole, UserRoleLabels } from "@/types/enums";
import { Button } from "@/components/ui/button";

export function RouteRoleGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const role = user?.role as UserRole | undefined;

  if (!canAccessPath(pathname, role, user?.locationId)) {
    const roleLabel = role ? UserRoleLabels[role] ?? role : "Pengguna";
    const isScopedProcurement =
      !!user?.locationId &&
      !!pathname &&
      ["/projects", "/vendors", "/price-comparison"].some(
        (p) => pathname === p || pathname.startsWith(p + "/"),
      );

    return (
      <div className="p-6 md:p-10 flex items-center justify-center min-h-[70vh]">
        <div className="max-w-md w-full rounded-xl border bg-white p-6 text-center shadow-sm space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold text-foreground">Akses Ditolak</h1>
            <p className="text-sm text-muted-foreground">
              {isScopedProcurement
                ? "Modul Pengadaan hanya tersedia untuk akun dengan cakupan nasional (tanpa batasan satu titik lokasi)."
                : `Peran Anda (${roleLabel}) tidak memiliki hak akses untuk membuka halaman ini.`}
            </p>
          </div>
          <div className="pt-1">
            <Link href="/dashboard">
              <Button size="sm">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Kembali ke Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
