"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  MapPin,
  Users,
  AlertTriangle,
  Truck,
  CheckCircle2,
  Clock,
  TrendingUp,
  Activity,
  RefreshCw,
  FileCheck2,
  Wallet,
  Briefcase,
  Building2,
  ArrowUpRight,
  Wrench,
  ShieldAlert,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { useInstallationSummary, useTickets, usePersonnelSummary } from "@/lib/hooks";
import { useLocationStats } from "@/lib/hooks/useLocations";
import { useAuthStore } from "@/lib/stores/auth";
import type { IncidentTicket } from "@/types/models";
import {
  TicketStatusLabels,
  TicketSeverityLabels,
  TicketStatus,
  TicketSeverity,
  LocationStatus,
  UserRole,
} from "@/types/enums";

const STATUS_PIE_CONFIG: Array<{ status: LocationStatus; name: string; color: string }> = [
  { status: LocationStatus.READY, name: "Siap", color: "#10b981" },
  { status: LocationStatus.INSTALLATION_IN_PROGRESS, name: "Instalasi", color: "#f59e0b" },
  { status: LocationStatus.PREPARATION, name: "Persiapan", color: "#94a3b8" },
  { status: LocationStatus.CLOSED, name: "Ditutup", color: "#cbd5e1" },
];

const TICKET_DOT_COLORS: Record<TicketStatus, string> = {
  [TicketStatus.OPEN]: "bg-blue-500",
  [TicketStatus.ASSIGNED]: "bg-indigo-500",
  [TicketStatus.IN_PROGRESS]: "bg-amber-500",
  [TicketStatus.ESCALATED]: "bg-red-500",
  [TicketStatus.RESOLVED]: "bg-emerald-500",
  [TicketStatus.CLOSED]: "bg-slate-400",
};

const SEVERITY_BADGE_CLASSES: Record<TicketSeverity, string> = {
  [TicketSeverity.CRITICAL]: "border-red-200 bg-red-50 text-red-700",
  [TicketSeverity.HIGH]: "border-orange-200 bg-orange-50 text-orange-700",
  [TicketSeverity.MEDIUM]: "border-amber-200 bg-amber-50 text-amber-700",
  [TicketSeverity.LOW]: "border-slate-200 bg-slate-50 text-slate-600",
};

const OPEN_TICKET_STATUSES = new Set<TicketStatus>([
  TicketStatus.OPEN,
  TicketStatus.ASSIGNED,
  TicketStatus.IN_PROGRESS,
  TicketStatus.ESCALATED,
]);

const OVERSIGHT_ROLES: UserRole[] = [
  UserRole.SUPERVISOR,
  UserRole.PIMPINAN,
  UserRole.PPK,
  UserRole.INSPEKTORAT,
];
const LOCATION_ACCESS_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.LOGISTICS,
  UserRole.COORDINATOR,
  ...OVERSIGHT_ROLES,
]);
const INSTALLATION_ACCESS_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.COORDINATOR,
  UserRole.TECHNICAL_IT,
  UserRole.TECHNICAL_ELECTRICAL,
  UserRole.TECHNICAL_SARPRAS,
  ...OVERSIGHT_ROLES,
]);
const ATTENDANCE_ACCESS_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.COORDINATOR,
  ...OVERSIGHT_ROLES,
]);

function truncateLabel(text: string, maxLen = 16): string {
  if (!text) return "-";
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function formatRelativeTime(isoDate: string, nowMs: number | null): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return "";
  if (nowMs === null) return "";
  const diffMin = Math.floor((nowMs - ts) / 60_000);
  if (diffMin < 1) return "baru saja";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Date(ts).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Jakarta",
  });
}

function KpiSkeleton() {
  return (
    <Card>
      <CardContent className="p-4 md:p-5">
        <div className="animate-pulse space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-24 rounded bg-slate-200" />
            <div className="h-9 w-9 rounded-full bg-slate-100" />
          </div>
          <div className="h-7 w-16 rounded bg-slate-200" />
          <div className="h-3 w-32 rounded bg-slate-100" />
        </div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const scopedLocationId = user?.locationId ?? null;
  const userRole = user?.role;

  // Lightweight aggregate queries only — no limit=500 fetches
  const statsQuery = useLocationStats();
  const installQuery = useInstallationSummary();
  const personnelQuery = usePersonnelSummary();
  const ticketsQuery = useTickets({ page: 1, limit: 5, sort: "latest" });

  const stats = statsQuery.data?.data;
  const personnelSummary = personnelQuery.data?.data;
  const recentTickets: IncidentTicket[] = Array.isArray(ticketsQuery.data?.data)
    ? ticketsQuery.data.data
    : [];

  const isLoadingPrimary = statsQuery.isLoading || personnelQuery.isLoading;
  const isFetchingAny =
    statsQuery.isFetching ||
    installQuery.isFetching ||
    personnelQuery.isFetching ||
    ticketsQuery.isFetching;
  const hasError =
    statsQuery.isError ||
    installQuery.isError ||
    personnelQuery.isError ||
    ticketsQuery.isError;

  const handleRefreshAll = () => {
    void Promise.all([
      statsQuery.refetch(),
      installQuery.refetch(),
      personnelQuery.refetch(),
      ticketsQuery.refetch(),
    ]);
  };

  // Installation progress sorted lowest-first so lagging sites stand out immediately
  const installChartData = useMemo(() => {
    const raw = Array.isArray(installQuery.data?.data) ? installQuery.data.data : [];
    const scoped = scopedLocationId
      ? raw.filter((r) => r.locationId === scopedLocationId)
      : raw;
    return [...scoped]
      .sort((a, b) => a.averagePercentage - b.averagePercentage)
      .map((d) => {
        const pct = Math.max(0, Math.min(100, Math.round(d.averagePercentage ?? 0)));
        return {
          lokasi: truncateLabel(d.locationName, 18),
          fullLokasi: d.locationName,
          province: d.province,
          pct,
          sisa: 100 - pct,
          completedMilestones: d.completedMilestones,
          totalMilestones: d.totalMilestones,
        };
      });
  }, [installQuery.data, scopedLocationId]);

  const installChartHeight = Math.max(220, Math.min(440, installChartData.length * 36 + 56));

  // Status Pie directly from backend stats.byStatus (eliminates limit=500 /locations call)
  const statusPieData = useMemo(() => {
    const byStatus = stats?.byStatus ?? {};
    return STATUS_PIE_CONFIG.map((cfg) => ({
      name: cfg.name,
      color: cfg.color,
      value: byStatus[cfg.status] ?? 0,
    }));
  }, [stats?.byStatus]);

  const totalStatusCount = statusPieData.reduce((acc, item) => acc + item.value, 0);

  // Personnel attendance per location with safe clamping (never negative)
  const personnelAttendanceData = useMemo(() => {
    const raw = personnelSummary?.byLocation ?? [];
    const scoped = scopedLocationId
      ? raw.filter((r) => r.locationId === scopedLocationId)
      : raw;
    return scoped.map((loc) => {
      const hadir = Math.max(0, Math.min(loc.total, loc.present));
      return {
        lokasi: truncateLabel(loc.locationName, 14),
        fullLokasi: loc.locationName,
        hadir,
        tidakHadir: Math.max(0, loc.total - hadir),
      };
    });
  }, [personnelSummary?.byLocation, scopedLocationId]);

  // Actionable alerts — only render bar when at least one needs attention
  const overdueTickets = stats?.overdueTickets ?? 0;
  const criticalTickets = stats?.criticalTickets ?? 0;
  const delayedLocations = stats?.delayedLocations ?? 0;
  const pendingBeritaAcara = stats?.pendingBeritaAcara ?? 0;
  const hasAlerts =
    overdueTickets > 0 ||
    criticalTickets > 0 ||
    delayedLocations > 0 ||
    pendingBeritaAcara > 0;

  const shipment = stats?.shipmentSummary ?? {
    total: stats?.shipmentInTransit ?? 0,
    packing: 0,
    inTransit: stats?.shipmentInTransit ?? 0,
    arrived: 0,
    received: 0,
    returned: 0,
  };

  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const canAccessLocations = !!userRole && LOCATION_ACCESS_ROLES.has(userRole);
  const canAccessInstallations = !!userRole && INSTALLATION_ACCESS_ROLES.has(userRole);
  const canAccessAttendance = !!userRole && ATTENDANCE_ACCESS_ROLES.has(userRole);
  const canAccessDocuments = canAccessLocations;
  const canAccessLogistics = canAccessLocations;
  const canAccessPersonnel = canAccessLocations;

  const todayLabel = nowMs
    ? new Date(nowMs).toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      })
    : "";

  const lastUpdatedLabel =
    nowMs && statsQuery.dataUpdatedAt
      ? new Date(statsQuery.dataUpdatedAt).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        })
      : null;

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-5 max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground text-xs md:text-sm mt-0.5">
            {scopedLocationId
              ? "Ringkasan operasional titik lokasi penugasan"
              : "Ringkasan pelaksanaan seleksi secara nasional"}
            {todayLabel && (
              <>
                {" · "}
                <span>{todayLabel}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {lastUpdatedLabel && (
            <span className="text-xs text-muted-foreground">
              Diperbarui {lastUpdatedLabel} WIB
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={isFetchingAny}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetchingAny ? "animate-spin" : ""}`} />
            Muat ulang
          </Button>
        </div>
      </div>

      {/* Error Banner */}
      {hasError && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs md:text-sm text-red-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>Sebagian data dashboard gagal dimuat. Periksa koneksi lalu coba muat ulang.</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            className="h-7 border-red-300 bg-white text-red-700 hover:bg-red-100 text-xs self-start sm:self-auto"
          >
            Coba lagi
          </Button>
        </div>
      )}

      {/* Actionable Alert Strip (only shown when action is needed) */}
      {hasAlerts && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5">
          <span className="text-xs font-semibold text-amber-900 mr-1 flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            Perlu Perhatian:
          </span>
          {overdueTickets > 0 && (
            <Link
              href="/incidents"
              className="inline-flex items-center gap-1.5 rounded-full bg-red-100 hover:bg-red-200/80 px-2.5 py-1 text-xs font-medium text-red-800 transition-colors"
            >
              <AlertTriangle className="h-3 w-3" />
              {overdueTickets} tiket lewat SLA
            </Link>
          )}
          {criticalTickets > 0 && (
            <Link
              href="/incidents"
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 hover:bg-rose-200/80 px-2.5 py-1 text-xs font-medium text-rose-800 transition-colors"
            >
              {criticalTickets} tiket kritis aktif
            </Link>
          )}
          {delayedLocations > 0 &&
            (canAccessInstallations ? (
              <Link
                href="/installations"
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 hover:bg-amber-200/80 px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors"
              >
                <Wrench className="h-3 w-3" />
                {delayedLocations} lokasi instalasi terlambat
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900">
                <Wrench className="h-3 w-3" />
                {delayedLocations} lokasi instalasi terlambat
              </span>
            ))}
          {pendingBeritaAcara > 0 &&
            (canAccessDocuments ? (
              <Link
                href="/documents?tab=berita-acara&status=PENDING_APPROVAL"
                className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 hover:bg-blue-200/80 px-2.5 py-1 text-xs font-medium text-blue-800 transition-colors"
              >
                <FileCheck2 className="h-3 w-3" />
                {pendingBeritaAcara} Berita Acara menunggu persetujuan
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-1 text-xs font-medium text-blue-800">
                <FileCheck2 className="h-3 w-3" />
                {pendingBeritaAcara} Berita Acara menunggu persetujuan
              </span>
            ))}
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        {isLoadingPrimary ? (
          <>
            <KpiSkeleton />
            <KpiSkeleton />
            <KpiSkeleton />
            <KpiSkeleton />
          </>
        ) : (
          <>
            {/* 1. Total Lokasi + Rata-rata Instalasi */}
            <Link href={canAccessLocations ? "/locations" : canAccessInstallations ? "/installations" : "/dashboard"} className="group block">
              <Card className="h-full transition-colors group-hover:border-blue-300">
                <CardContent className="p-4 md:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs md:text-sm text-muted-foreground font-medium truncate">
                        Total Lokasi
                      </p>
                      <p className="text-2xl md:text-3xl font-bold mt-1">
                        {(stats?.totalLocations ?? 0).toLocaleString("id-ID")}
                      </p>
                    </div>
                    <div className="h-9 w-9 md:h-11 md:w-11 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                      <MapPin className="h-4 w-4 md:h-5 md:w-5 text-blue-600" />
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1 text-emerald-600 font-medium">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        {(stats?.activeLocations ?? 0).toLocaleString("id-ID")} siap
                      </span>
                      <span className="text-muted-foreground">
                        Instalasi {stats?.installationProgress ?? 0}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{
                          width: `${Math.max(0, Math.min(100, stats?.installationProgress ?? 0))}%`,
                        }}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>

            {/* 2. Tenaga Teknis + Unassigned Context */}
            <Link href={canAccessPersonnel ? "/personnel" : "/dashboard"} className="group block">
              <Card className="h-full transition-colors group-hover:border-emerald-300">
                <CardContent className="p-4 md:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs md:text-sm text-muted-foreground font-medium truncate">
                        Tenaga Teknis
                      </p>
                      <p className="text-2xl md:text-3xl font-bold mt-1">
                        {(personnelSummary?.total ?? 0).toLocaleString("id-ID")}
                      </p>
                    </div>
                    <div className="h-9 w-9 md:h-11 md:w-11 rounded-full bg-emerald-50 flex items-center justify-center shrink-0">
                      <Users className="h-4 w-4 md:h-5 md:w-5 text-emerald-600" />
                    </div>
                  </div>
                  <div className="mt-3 space-y-0.5">
                    <div className="flex items-center gap-1 text-xs text-emerald-600 font-medium">
                      <TrendingUp className="h-3 w-3 shrink-0" />
                      <span>{(personnelSummary?.presentToday ?? 0).toLocaleString("id-ID")} hadir hari ini</span>
                    </div>
                    {(personnelSummary?.unassigned ?? 0) > 0 && (
                      <p className="text-[11px] text-amber-600 truncate">
                        {personnelSummary?.unassigned} belum ditempatkan
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </Link>

            {/* 3. Tiket Insiden + SLA Status */}
            <Link href="/incidents" className="group block">
              <Card className="h-full transition-colors group-hover:border-red-300">
                <CardContent className="p-4 md:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs md:text-sm text-muted-foreground font-medium truncate">
                        Tiket Terbuka
                      </p>
                      <p className="text-2xl md:text-3xl font-bold mt-1">
                        {(stats?.openTickets ?? 0).toLocaleString("id-ID")}
                      </p>
                    </div>
                    <div className="h-9 w-9 md:h-11 md:w-11 rounded-full bg-red-50 flex items-center justify-center shrink-0">
                      <AlertTriangle className="h-4 w-4 md:h-5 md:w-5 text-red-600" />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    {overdueTickets > 0 ? (
                      <span className="text-red-600 font-medium">{overdueTickets} lewat SLA</span>
                    ) : (
                      <span className="flex items-center gap-1 text-muted-foreground font-medium">
                        <Activity className="h-3 w-3 shrink-0" />
                        {(stats?.resolvedTickets ?? 0).toLocaleString("id-ID")} selesai
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            </Link>

            {/* 4. Logistik & Pengiriman (Full Breakdown) */}
            <Link href={canAccessLogistics ? "/logistics" : "/dashboard"} className="group block">
              <Card className="h-full transition-colors group-hover:border-amber-300">
                <CardContent className="p-4 md:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs md:text-sm text-muted-foreground font-medium truncate">
                        Pengiriman
                      </p>
                      <p className="text-2xl md:text-3xl font-bold mt-1">
                        {shipment.inTransit.toLocaleString("id-ID")}
                      </p>
                    </div>
                    <div className="h-9 w-9 md:h-11 md:w-11 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
                      <Truck className="h-4 w-4 md:h-5 md:w-5 text-amber-600" />
                    </div>
                  </div>
                  <div className="mt-3 space-y-0.5">
                    <div className="flex items-center gap-1 text-xs text-amber-600 font-medium">
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>dalam perjalanan</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {shipment.packing} kemas · {shipment.arrived + shipment.received} tiba/diterima
                    </p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          </>
        )}
      </div>

      {/* Role-Aware Internal Summary Row (only rendered when backend grants access) */}
      {(stats?.expensesSummary || stats?.procurementSummary) && (
        <div
          className={`grid grid-cols-1 ${
            stats?.expensesSummary && stats?.procurementSummary ? "md:grid-cols-2" : ""
          } gap-3 md:gap-4`}
        >
          {stats.expensesSummary && (
            <Link href="/expenses" className="group block">
              <Card className="transition-colors group-hover:border-slate-300">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <Wallet className="h-4 w-4 text-slate-700" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground font-medium">
                        Pengeluaran Lapangan
                      </p>
                      <p className="text-base md:text-lg font-bold truncate">
                        {formatRupiah(stats.expensesSummary.totalAmount)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0">
                    <span>{stats.expensesSummary.count} transaksi</span>
                    <ArrowUpRight className="h-3.5 w-3.5 group-hover:text-foreground transition-colors" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          )}

          {stats.procurementSummary && (
            <Card>
              <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
                <Link href="/projects" className="flex items-center gap-3 min-w-0 group">
                  <div className="h-9 w-9 rounded-lg bg-indigo-50 flex items-center justify-center shrink-0">
                    <Briefcase className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground font-medium">
                      Proyek &amp; Pengadaan
                    </p>
                    <p className="text-sm md:text-base font-bold group-hover:text-indigo-700 transition-colors">
                      {stats.procurementSummary.activeProjects} aktif
                      <span className="text-xs font-normal text-muted-foreground ml-1.5">
                        ({stats.procurementSummary.draftProjects} draft · {stats.procurementSummary.completedProjects} selesai)
                      </span>
                    </p>
                  </div>
                </Link>
                <Link
                  href="/vendors"
                  className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 transition-colors"
                >
                  <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>{stats.procurementSummary.totalVendors} vendor rekanan</span>
                  <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                </Link>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Charts Row 1: Progress Instalasi & Status Lokasi */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold">Progress Titik Lokasi</CardTitle>
              <CardDescription className="text-xs">
                Akumulasi persentase instalasi per lokasi (diurutkan dari terendah)
              </CardDescription>
            </div>
            {canAccessInstallations && (
              <Link href="/installations" className="text-xs text-primary hover:underline font-medium shrink-0">
                Detail
              </Link>
            )}
          </CardHeader>
          <CardContent>
            {installQuery.isLoading ? (
              <div className="h-[240px] flex items-center justify-center text-xs text-muted-foreground animate-pulse">
                Memuat progress instalasi...
              </div>
            ) : installChartData.length === 0 ? (
              <div className="h-[240px] flex flex-col items-center justify-center gap-2 text-center">
                <MapPin className="h-7 w-7 text-slate-300" />
                <p className="text-sm text-muted-foreground">Belum ada data titik lokasi</p>
                {canAccessLocations && (
                  <Link href="/locations" className="text-xs text-primary hover:underline font-medium">
                    Kelola Titik Lokasi
                  </Link>
                )}
              </div>
            ) : (
              <div className="max-h-[440px] overflow-y-auto pr-1">
                <div style={{ height: installChartHeight }}>
                  <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 280 }}>
                    <BarChart
                      layout="vertical"
                      data={installChartData}
                      margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                      <XAxis
                        type="number"
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 10 }}
                      />
                      <YAxis
                        type="category"
                        dataKey="lokasi"
                        tick={{ fontSize: 10 }}
                        width={110}
                      />
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => [`${value}%`, String(name)]}
                        labelFormatter={(_label, payload) => {
                          const row = payload?.[0]?.payload as
                            | { fullLokasi?: string; province?: string }
                            | undefined;
                          if (!row?.fullLokasi) return "";
                          return row.province
                            ? `${row.fullLokasi} (${row.province})`
                            : row.fullLokasi;
                        }}
                        contentStyle={{
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="pct" stackId="a" fill="#10b981" name="Selesai" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="sisa" stackId="a" fill="#e2e8f0" name="Belum" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Status Lokasi</CardTitle>
            <CardDescription className="text-xs">Distribusi status seluruh lokasi</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[190px]">
              {statsQuery.isLoading ? (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground animate-pulse">
                  Memuat status...
                </div>
              ) : totalStatusCount === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                  Belum ada data lokasi
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 280, height: 190 }}>
                  <PieChart>
                    <Pie
                      data={statusPieData.filter((d) => d.value > 0)}
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {statusPieData
                        .filter((d) => d.value > 0)
                        .map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: "8px", fontSize: "12px" }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="space-y-2 mt-2">
              {statusPieData.map((item) => {
                const pct =
                  totalStatusCount > 0 ? Math.round((item.value / totalStatusCount) * 100) : 0;
                return (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-muted-foreground">{item.name}</span>
                    </div>
                    <span className="font-medium tabular-nums">
                      {item.value.toLocaleString("id-ID")}
                      {totalStatusCount > 0 && (
                        <span className="text-muted-foreground font-normal ml-1">({pct}%)</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Presensi Tenaga Teknis & Tiket Insiden Terbaru */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold">Presensi Tenaga Teknis</CardTitle>
              <CardDescription className="text-xs">
                Kehadiran tenaga teknis hari ini per titik lokasi
              </CardDescription>
            </div>
            {canAccessAttendance && (
              <Link href="/attendance" className="text-xs text-primary hover:underline font-medium shrink-0">
                Presensi
              </Link>
            )}
          </CardHeader>
          <CardContent>
            <div className="h-[230px]">
              {personnelQuery.isLoading ? (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground animate-pulse">
                  Memuat data presensi...
                </div>
              ) : personnelAttendanceData.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-1.5 text-center px-4">
                  <Users className="h-7 w-7 text-slate-300" />
                  <p className="text-sm text-muted-foreground">
                    {(personnelSummary?.unassigned ?? 0) > 0
                      ? `${personnelSummary?.unassigned} tenaga teknis belum ditempatkan ke lokasi`
                      : "Belum ada data tenaga teknis"}
                  </p>
                  {canAccessPersonnel && (
                    <Link href="/personnel" className="text-xs text-primary hover:underline font-medium">
                      Atur Penempatan Tenaga Teknis
                    </Link>
                  )}
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 500, height: 230 }}>
                  <BarChart
                    data={personnelAttendanceData}
                    margin={{ top: 5, right: 10, left: -12, bottom: personnelAttendanceData.length > 4 ? 24 : 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis
                      dataKey="lokasi"
                      tick={{ fontSize: 10 }}
                      angle={personnelAttendanceData.length > 4 ? -20 : 0}
                      textAnchor={personnelAttendanceData.length > 4 ? "end" : "middle"}
                      interval={0}
                    />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip
                      labelFormatter={(_label, payload) => {
                        const row = payload?.[0]?.payload as { fullLokasi?: string } | undefined;
                        return row?.fullLokasi ?? "";
                      }}
                      contentStyle={{ borderRadius: "8px", fontSize: "12px" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar dataKey="hadir" stackId="a" fill="#10b981" name="Hadir" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="tidakHadir" stackId="a" fill="#fca5a5" name="Tidak Hadir" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold">Tiket Insiden Terbaru</CardTitle>
                <CardDescription className="text-xs">5 tiket terakhir yang dilaporkan</CardDescription>
              </div>
              <Link href="/incidents" className="text-xs text-primary hover:underline font-medium shrink-0">
                Lihat semua
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {ticketsQuery.isLoading ? (
              <div className="space-y-2.5 animate-pulse">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-14 rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : recentTickets.length === 0 ? (
              <div className="h-[230px] flex flex-col items-center justify-center gap-1.5 text-center">
                <CheckCircle2 className="h-7 w-7 text-emerald-400" />
                <p className="text-sm text-muted-foreground">Tidak ada tiket insiden terbaru</p>
                <p className="text-xs text-muted-foreground/80">
                  Seluruh operasional berjalan tanpa kendala tercatat
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentTickets.slice(0, 5).map((ticket) => {
                  const isOpen = OPEN_TICKET_STATUSES.has(ticket.status);
                  const slaMs = ticket.slaExpiresAt ? new Date(ticket.slaExpiresAt).getTime() : NaN;
                  const isOverdue = isOpen && nowMs !== null && !Number.isNaN(slaMs) && slaMs < nowMs;
                  const locName = ticket.location?.name || ticket.locationId;
                  return (
                    <Link
                      key={ticket.id}
                      href="/incidents"
                      className="flex items-start gap-3 p-3 rounded-lg bg-gray-50/80 hover:bg-gray-100/80 transition-colors"
                    >
                      <div
                        className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                          TICKET_DOT_COLORS[ticket.status] ?? "bg-slate-400"
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium truncate">{ticket.title}</p>
                          <span className="text-[11px] text-muted-foreground shrink-0">
                            {formatRelativeTime(ticket.createdAt, nowMs)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {ticket.ticketNumber && (
                            <span className="text-[11px] font-mono text-muted-foreground">
                              {ticket.ticketNumber}
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground truncate max-w-[160px]">
                            · {locName}
                          </span>
                          <Badge
                            variant="outline"
                            className={`text-[10px] px-1.5 py-0 ${
                              SEVERITY_BADGE_CLASSES[ticket.severity] ?? ""
                            }`}
                          >
                            {TicketSeverityLabels[ticket.severity] ?? ticket.severity}
                          </Badge>
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                            {TicketStatusLabels[ticket.status] ?? ticket.status}
                          </Badge>
                          {isOverdue && (
                            <Badge className="text-[10px] px-1.5 py-0 bg-red-600 text-white hover:bg-red-600">
                              Lewat SLA
                            </Badge>
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
