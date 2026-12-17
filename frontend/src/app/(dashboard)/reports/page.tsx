'use client';

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  SearchableSelect, type SearchableSelectOption,
} from "@/components/ui/searchable-select";
import {
  FileText, BarChart3, MapPin, AlertTriangle, Truck, Wrench,
  Loader2, FileCheck2, Download, Printer, Shield, ChevronLeft, ChevronRight,
  ExternalLink,
} from "lucide-react";
import { reportsApi } from "@/lib/api/reports";
import { useLocationOptions, usePermissions } from "@/lib/hooks";
import { useAuthStore } from "@/lib/stores/auth";
import { formatDateShort } from "@/lib/format";
import {
  BeritaAcaraType, BeritaAcaraTypeCodes, BeritaAcaraTypeLabels,
  LocationStatus, LocationStatusLabels,
  ShipmentStatus, ShipmentStatusLabels,
  TicketSeverity, TicketSeverityLabels,
  TicketStatus, TicketStatusLabels,
  UserRole, UserRoleLabels,
} from "@/types/enums";

type ReportTab =
  | "executive"
  | "locations"
  | "berita-acara"
  | "logistics"
  | "installations"
  | "incidents"
  | "audit-log";

const BA_TYPES: BeritaAcaraType[] = [
  BeritaAcaraType.BA_PENGANTARAN,
  BeritaAcaraType.BA_UJI_FUNGSI,
  BeritaAcaraType.BA_PERUBAHAN_VOLUME,
  BeritaAcaraType.BA_HARIAN,
  BeritaAcaraType.BA_KENDALA,
  BeritaAcaraType.BA_DEINSTALASI,
  BeritaAcaraType.BA_SERAH_TERIMA,
];

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function statusPillColor(status: string | null) {
  if (status === "FINAL") return "bg-emerald-100 text-emerald-700";
  if (status === "PENDING_APPROVAL") return "bg-amber-100 text-amber-800";
  if (status === "REJECTED") return "bg-red-100 text-red-700";
  return "bg-muted text-muted-foreground";
}

// ── Tab 1: Ringkasan Eksekutif ───────────────────────────────────────────────
function ExecutiveTab({ locationId }: { locationId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["reports", "executive", locationId ?? "ALL"],
    queryFn: () => reportsApi.getExecutive(locationId),
    staleTime: 30_000,
  });

  if (isLoading) return <LoadingState />;
  const report = data?.data;
  if (!report) return <EmptyState text="Data ringkasan eksekutif belum tersedia." />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="Kesiapan Lokasi"
          value={`${report.kpi.readinessRate}%`}
          sub={`${report.kpi.readyLocations} siap dari ${report.kpi.totalLocations} lokasi`}
          accent="text-emerald-600"
        />
        <KpiCard
          label="Logistik Diterima"
          value={`${report.kpi.logisticsRate}%`}
          sub={`${report.kpi.receivedShipments} diterima dari ${report.kpi.totalShipments} pengiriman`}
          accent="text-blue-600"
        />
        <KpiCard
          label="Insiden Terbuka"
          value={report.kpi.openTickets}
          sub={`Dari total ${report.kpi.totalTickets} tiket tercatat`}
          accent={report.kpi.openTickets > 0 ? "text-amber-600" : "text-foreground"}
        />
        <KpiCard
          label="Tenaga Teknis"
          value={report.kpi.totalPersonnel}
          sub="Personel terdaftar pada cakupan ini"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Sebaran Status Titik Lokasi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {report.locationsByStatus.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">Belum ada data titik lokasi.</p>
            ) : (
              report.locationsByStatus.map((row) => {
                const pct = report.kpi.totalLocations ? Math.round((row.count / report.kpi.totalLocations) * 100) : 0;
                return (
                  <div key={row.status} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{LocationStatusLabels[row.status] ?? row.status}</span>
                      <span className="tabular-nums text-muted-foreground">{row.count} ({pct}%)</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full bg-primary/80" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Sebaran Titik Lokasi per Provinsi</CardTitle>
          </CardHeader>
          <CardContent>
            {report.locationsByProvince.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">Belum ada data provinsi.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y text-xs">
                {report.locationsByProvince.map((row) => (
                  <div key={row.province} className="py-2 flex items-center justify-between">
                    <span>{row.province}</span>
                    <Badge variant="outline" className="tabular-nums text-[11px]">{row.count} lokasi</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ── Tab 2: Laporan Titik Lokasi ──────────────────────────────────────────────
function LocationsTab({ locationId }: { locationId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["reports", "locations", locationId ?? "ALL"],
    queryFn: () => reportsApi.getLocations(locationId),
    staleTime: 30_000,
  });

  if (isLoading) return <LoadingState />;
  const rows = data?.data ?? [];

  const handleExport = () => {
    downloadCsv(
      `Laporan_Lokasi_${new Date().toISOString().slice(0, 10)}.csv`,
      ["Kode", "Nama Lokasi", "Provinsi", "Kota/Kab", "Status", "Kapasitas", "Mulai", "Selesai", "Koordinator", "Instalasi (%)", "Tiket Terbuka", "Tiket Kritis"],
      rows.map((r) => [
        r.code,
        r.name,
        r.province,
        r.city,
        LocationStatusLabels[r.status] ?? r.status,
        r.capacity,
        r.startDate ? r.startDate.slice(0, 10) : "",
        r.endDate ? r.endDate.slice(0, 10) : "",
        r.coordinator?.name ?? "",
        r.installationAvgPct,
        r.openTickets,
        r.criticalTickets,
      ]),
    );
  };

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 flex-wrap">
        <div>
          <CardTitle className="text-base">Rekap Status &amp; Progres Titik Lokasi</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">{rows.length} titik lokasi tercatat</p>
        </div>
        <Button size="sm" variant="outline" className="h-8 text-xs print:hidden" disabled={rows.length === 0} onClick={handleExport}>
          <Download className="h-3.5 w-3.5 mr-1.5" /> Unduh CSV
        </Button>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState text="Belum ada titik lokasi terdaftar." />
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-y bg-muted/30 text-left text-muted-foreground">
                <th className="px-4 py-2.5 font-semibold">Titik Lokasi</th>
                <th className="px-3 py-2.5 font-semibold">Wilayah</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold text-right">Kapasitas</th>
                <th className="px-3 py-2.5 font-semibold">Jadwal</th>
                <th className="px-3 py-2.5 font-semibold text-right">Instalasi</th>
                <th className="px-4 py-2.5 font-semibold text-right">Insiden Aktif</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/15">
                  <td className="px-4 py-2.5">
                    <Link href={`/locations/detail?id=${r.id}`} className="font-medium hover:text-primary hover:underline inline-flex items-center gap-1">
                      {r.name}
                      <ExternalLink className="h-3 w-3 opacity-50 print:hidden" />
                    </Link>
                    <p className="text-[10px] font-mono text-muted-foreground">{r.code}</p>
                  </td>
                  <td className="px-3 py-2.5">
                    <p>{r.city}</p>
                    <p className="text-[10px] text-muted-foreground">{r.province}</p>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Badge variant="outline" className="text-[10px]">{LocationStatusLabels[r.status] ?? r.status}</Badge>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.capacity}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                    {r.startDate && r.endDate ? `${formatDateShort(r.startDate)} – ${formatDateShort(r.endDate)}` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-medium">{r.installationAvgPct}%</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {r.openTickets > 0 ? (
                      <span className={r.criticalTickets > 0 ? "text-red-600 font-semibold" : "text-amber-700 font-medium"}>
                        {r.openTickets}{r.criticalTickets > 0 ? ` (${r.criticalTickets} kritis)` : ""}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}

// ── Tab 3: Rekap Berita Acara ────────────────────────────────────────────────
function BeritaAcaraTab({ locationId }: { locationId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["reports", "berita-acara", locationId ?? "ALL"],
    queryFn: () => reportsApi.getBeritaAcara(locationId),
    staleTime: 30_000,
  });

  if (isLoading) return <LoadingState />;
  const rows = data?.data ?? [];
  const totalBA = rows.reduce((s, r) => s + r.totalBA, 0);
  const totalPending = rows.reduce((s, r) => s + r.pendingCount, 0);
  const totalApproved = rows.reduce((s, r) => s + r.approvedCount, 0);
  const totalRejected = rows.reduce((s, r) => s + r.rejectedCount, 0);

  const handleExport = () => {
    downloadCsv(
      `Laporan_BeritaAcara_${new Date().toISOString().slice(0, 10)}.csv`,
      ["Lokasi", "Kota", "Provinsi", ...BA_TYPES.map((t) => BeritaAcaraTypeCodes[t]), "Total BA", "Menunggu", "Disetujui", "Ditolak"],
      rows.map((r) => [
        r.locationName,
        r.city,
        r.province,
        ...BA_TYPES.map((t) => r.byType[t]?.count ?? 0),
        r.totalBA,
        r.pendingCount,
        r.approvedCount,
        r.rejectedCount,
      ]),
    );
  };

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3 flex-wrap">
        <div>
          <CardTitle className="text-base">Matriks Upload &amp; Persetujuan Berita Acara</CardTitle>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <Badge variant="outline" className="text-[11px]">{totalBA} total BA</Badge>
            <Badge variant="outline" className="text-[11px] text-amber-800 bg-amber-50 border-amber-200">{totalPending} menunggu</Badge>
            <Badge variant="outline" className="text-[11px] text-emerald-700 bg-emerald-50 border-emerald-200">{totalApproved} disetujui</Badge>
            {totalRejected > 0 && (
              <Badge variant="outline" className="text-[11px] text-red-700 bg-red-50 border-red-200">{totalRejected} ditolak</Badge>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          {totalPending > 0 && (
            <Link href="/documents?tab=berita-acara&status=PENDING_APPROVAL">
              <Button size="sm" variant="default" className="h-8 text-xs">
                Tinjau Antrean ({totalPending})
              </Button>
            </Link>
          )}
          <Button size="sm" variant="outline" className="h-8 text-xs" disabled={rows.length === 0} onClick={handleExport}>
            <Download className="h-3.5 w-3.5 mr-1.5" /> Unduh CSV
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState text="Belum ada titik lokasi untuk direkap." />
        ) : (
          <>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y bg-muted/30 text-muted-foreground">
                  <th className="text-left px-4 py-2.5 font-semibold">Titik Lokasi</th>
                  {BA_TYPES.map((t) => (
                    <th key={t} className="text-center px-2 py-2.5 font-semibold whitespace-nowrap" title={BeritaAcaraTypeLabels[t]}>
                      {BeritaAcaraTypeCodes[t]}
                    </th>
                  ))}
                  <th className="text-center px-3 py-2.5 font-semibold">Menunggu</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.locationId} className="hover:bg-muted/15">
                    <td className="px-4 py-2.5">
                      <Link href={`/locations/detail?id=${r.locationId}`} className="font-medium hover:text-primary hover:underline">
                        {r.locationName}
                      </Link>
                      <p className="text-[10px] text-muted-foreground">{r.city}, {r.province}</p>
                    </td>
                    {BA_TYPES.map((t) => {
                      const cell = r.byType[t];
                      return (
                        <td key={t} className="px-2 py-2.5 text-center">
                          {cell ? (
                            <span
                              className={`inline-flex items-center justify-center min-w-6 h-5 px-1.5 rounded-full text-[10px] font-semibold ${statusPillColor(cell.latestStatus)}`}
                              title={`${cell.count} dokumen`}
                            >
                              {cell.count}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 text-center">
                      {r.pendingCount > 0 ? (
                        <Badge variant="outline" className="text-[10px] text-amber-800 bg-amber-50 border-amber-300">
                          {r.pendingCount}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center gap-4 px-4 py-3 border-t flex-wrap text-[11px] text-muted-foreground">
              <span className="font-semibold uppercase text-[10px]">Legenda Status</span>
              {[
                { l: "Menunggu persetujuan", c: "bg-amber-100" },
                { l: "Disetujui", c: "bg-emerald-100" },
                { l: "Ditolak", c: "bg-red-100" },
              ].map((x) => (
                <span key={x.l} className="inline-flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${x.c}`} /> {x.l}
                </span>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Tab 4: Laporan Logistik ──────────────────────────────────────────────────
function LogisticsTab({ locationId }: { locationId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["reports", "logistics", locationId ?? "ALL"],
    queryFn: () => reportsApi.getLogistics(locationId),
    staleTime: 30_000,
  });

  if (isLoading) return <LoadingState />;
  const report = data?.data;
  if (!report) return <EmptyState text="Data laporan logistik belum tersedia." />;

  const originLabel = (origin: string) => (origin === "wh-1" ? "Gudang Pusat" : origin);

  const handleExport = () => {
    downloadCsv(
      `Laporan_Logistik_${new Date().toISOString().slice(0, 10)}.csv`,
      ["No. Pengiriman", "Asal / Pemasok", "Tujuan", "Provinsi", "Status", "Dikirim", "Diterima", "Penerima", "Catatan"],
      report.shipments.map((s) => [
        s.shipmentNumber,
        originLabel(s.originWarehouseId),
        s.destination?.name ?? "",
        s.destination?.province ?? "",
        ShipmentStatusLabels[s.status] ?? s.status,
        s.shippedAt ? s.shippedAt.slice(0, 10) : "",
        s.receivedAt ? s.receivedAt.slice(0, 10) : "",
        s.receivedBy ?? "",
        s.trackingNotes ?? "",
      ]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <KpiCard label="Total Pengiriman" value={report.summary.total} />
        <KpiCard label="Packing" value={report.summary.packing} />
        <KpiCard label="Dalam Perjalanan" value={report.summary.inTransit} accent="text-blue-600" />
        <KpiCard label="Tiba" value={report.summary.arrived} accent="text-amber-600" />
        <KpiCard label="Diterima" value={report.summary.received} accent="text-emerald-600" />
      </div>

      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Daftar Pengiriman Logistik</CardTitle>
          <Button size="sm" variant="outline" className="h-8 text-xs print:hidden" disabled={report.shipments.length === 0} onClick={handleExport}>
            <Download className="h-3.5 w-3.5 mr-1.5" /> Unduh CSV
          </Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {report.shipments.length === 0 ? (
            <EmptyState text="Belum ada catatan pengiriman logistik." />
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y bg-muted/30 text-left text-muted-foreground">
                  <th className="px-4 py-2.5 font-semibold">No. Pengiriman</th>
                  <th className="px-3 py-2.5 font-semibold">Asal / Pemasok → Tujuan</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Waktu / Penerima</th>
                  <th className="px-4 py-2.5 font-semibold">Dibuat Oleh</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/15">
                    <td className="px-4 py-2.5 font-mono font-medium">{s.shipmentNumber}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-medium">{originLabel(s.originWarehouseId)} → {s.destination?.name ?? "—"}</p>
                      {s.destination?.province && <p className="text-[10px] text-muted-foreground">{s.destination.province}</p>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Badge variant="outline" className="text-[10px]">{ShipmentStatusLabels[s.status] ?? s.status}</Badge>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                      {s.receivedAt
                        ? `Diterima ${formatDateShort(s.receivedAt)}${s.receivedBy ? ` (${s.receivedBy})` : ""}`
                        : s.arrivedAt
                        ? `Tiba ${formatDateShort(s.arrivedAt)}`
                        : s.shippedAt
                        ? `Dikirim ${formatDateShort(s.shippedAt)}`
                        : `Dibuat ${formatDateShort(s.createdAt)}`}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{s.createdBy?.name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Tab 5: Laporan Instalasi ─────────────────────────────────────────────────
function InstallationsTab({ locationId }: { locationId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["reports", "installations", locationId ?? "ALL"],
    queryFn: () => reportsApi.getInstallations(locationId),
    staleTime: 30_000,
  });

  if (isLoading) return <LoadingState />;
  const rows = data?.data ?? [];

  const handleExport = () => {
    downloadCsv(
      `Laporan_Instalasi_${new Date().toISOString().slice(0, 10)}.csv`,
      ["Lokasi", "Provinsi", "Status Lokasi", "Item Selesai", "Total Item", "Rata-rata Instalasi (%)"],
      rows.map((r) => [
        r.locationName,
        r.province,
        LocationStatusLabels[r.status] ?? r.status,
        r.completedMilestones,
        r.totalMilestones,
        r.averagePercentage,
      ]),
    );
  };

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">Rekap Progres Instalasi Sarpras per Lokasi</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">Dihitung otomatis dari persentase instalasi item barang di setiap titik lokasi</p>
        </div>
        <Button size="sm" variant="outline" className="h-8 text-xs print:hidden" disabled={rows.length === 0} onClick={handleExport}>
          <Download className="h-3.5 w-3.5 mr-1.5" /> Unduh CSV
        </Button>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState text="Belum ada data instalasi lokasi." />
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-y bg-muted/30 text-left text-muted-foreground">
                <th className="px-4 py-2.5 font-semibold">Titik Lokasi</th>
                <th className="px-3 py-2.5 font-semibold">Provinsi</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold text-right">Item Selesai</th>
                <th className="px-4 py-2.5 font-semibold w-52">Progres Rata-rata</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.locationId} className="hover:bg-muted/15">
                  <td className="px-4 py-2.5">
                    <Link href={`/locations/detail?id=${r.locationId}`} className="font-medium hover:text-primary hover:underline">
                      {r.locationName}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">{r.province}</td>
                  <td className="px-3 py-2.5">
                    <Badge variant="outline" className="text-[10px]">{LocationStatusLabels[r.status] ?? r.status}</Badge>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {r.completedMilestones}/{r.totalMilestones}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className={`h-full rounded-full ${r.averagePercentage >= 100 ? "bg-emerald-500" : "bg-primary"}`}
                          style={{ width: `${Math.min(100, r.averagePercentage)}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-semibold tabular-nums">{r.averagePercentage}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}

// ── Tab 6: Laporan Insiden & SLA ─────────────────────────────────────────────
function IncidentsTab({ locationId }: { locationId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["reports", "incidents", locationId ?? "ALL"],
    queryFn: () => reportsApi.getIncidents(locationId),
    staleTime: 30_000,
  });

  if (isLoading) return <LoadingState />;
  const report = data?.data;
  if (!report) return <EmptyState text="Data laporan insiden belum tersedia." />;

  const handleExport = () => {
    downloadCsv(
      `Laporan_Insiden_${new Date().toISOString().slice(0, 10)}.csv`,
      ["Kode", "Judul", "Lokasi", "Provinsi", "Prioritas", "Status", "PIC", "Batas SLA", "Selesai"],
      report.tickets.map((t) => [
        t.code,
        t.title,
        t.location?.name ?? "",
        t.location?.province ?? "",
        TicketSeverityLabels[t.severity] ?? t.severity,
        TicketStatusLabels[t.status] ?? t.status,
        t.assignee?.name ?? "",
        t.slaExpiresAt.slice(0, 16).replace("T", " "),
        t.resolvedAt ? t.resolvedAt.slice(0, 16).replace("T", " ") : "",
      ]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard label="Total Tiket" value={report.summary.total} />
        <KpiCard label="Terbuka" value={report.summary.open} accent="text-amber-600" />
        <KpiCard label="Ditangani" value={report.summary.inProgress} accent="text-blue-600" />
        <KpiCard label="Selesai" value={report.summary.resolved} accent="text-emerald-600" />
        <KpiCard label="Lewat SLA" value={report.summary.overdueSLA} accent={report.summary.overdueSLA > 0 ? "text-red-600" : "text-foreground"} />
        <KpiCard label="Rata² Resolusi" value={`${report.summary.avgResolutionMinutes} mnt`} />
      </div>

      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Daftar Tiket Insiden &amp; Kepatuhan SLA</CardTitle>
          <Button size="sm" variant="outline" className="h-8 text-xs print:hidden" disabled={report.tickets.length === 0} onClick={handleExport}>
            <Download className="h-3.5 w-3.5 mr-1.5" /> Unduh CSV
          </Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {report.tickets.length === 0 ? (
            <EmptyState text="Belum ada tiket insiden tercatat." />
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y bg-muted/30 text-left text-muted-foreground">
                  <th className="px-4 py-2.5 font-semibold">Tiket</th>
                  <th className="px-3 py-2.5 font-semibold">Lokasi</th>
                  <th className="px-3 py-2.5 font-semibold">Prioritas</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">PIC</th>
                  <th className="px-4 py-2.5 font-semibold">Batas SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.tickets.map((t) => (
                  <tr key={t.id} className="hover:bg-muted/15">
                    <td className="px-4 py-2.5 max-w-[260px]">
                      <p className="font-medium truncate">{t.title}</p>
                      <p className="text-[10px] font-mono text-muted-foreground">{t.code}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p>{t.location?.name ?? "—"}</p>
                      {t.location?.province && <p className="text-[10px] text-muted-foreground">{t.location.province}</p>}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline" className="text-[10px]">{TicketSeverityLabels[t.severity] ?? t.severity}</Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline" className="text-[10px]">{TicketStatusLabels[t.status] ?? t.status}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{t.assignee?.name ?? "—"}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{formatDateShort(t.slaExpiresAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Tab 7: Audit Log Sistem (khusus SUPER_ADMIN) ─────────────────────────────
const AUDIT_ENTITIES: SearchableSelectOption[] = [
  { value: "", label: "Semua Entitas" },
  { value: "locations", label: "Titik Lokasi" },
  { value: "projects", label: "Proyek & RAB" },
  { value: "vendors", label: "Vendor" },
  { value: "logistics", label: "Logistik" },
  { value: "incidents", label: "Insiden" },
  { value: "personnel", label: "Tenaga Teknis & Presensi" },
  { value: "berita-acara", label: "Berita Acara" },
  { value: "documents", label: "Dokumen" },
  { value: "expenses", label: "Pengeluaran" },
  { value: "users", label: "Pengguna" },
  { value: "master-data", label: "Master Data" },
  { value: "auth", label: "Autentikasi" },
];

function AuditLogTab() {
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["reports", "audit-log", entityType, page],
    queryFn: () => reportsApi.getAuditLog({ entityType: entityType || undefined, page, limit: 30 }),
    staleTime: 15_000,
  });

  const payload = data?.data;
  const rows = payload?.data ?? [];

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base">Audit Log Aktivitas Sistem</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Rekam jejak perubahan data sensitif &amp; autentikasi ({payload?.total ?? 0} entri)
          </p>
        </div>
        <div className="w-full sm:w-56 print:hidden">
          <SearchableSelect
            options={AUDIT_ENTITIES}
            value={entityType}
            onValueChange={(v) => { setEntityType(v); setPage(1); }}
            placeholder="Filter entitas..."
          />
        </div>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        {isLoading ? (
          <LoadingState />
        ) : rows.length === 0 ? (
          <EmptyState text="Tidak ada entri audit log yang cocok." />
        ) : (
          <>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y bg-muted/30 text-left text-muted-foreground">
                  <th className="px-4 py-2.5 font-semibold">Waktu</th>
                  <th className="px-3 py-2.5 font-semibold">Pengguna</th>
                  <th className="px-3 py-2.5 font-semibold">Aksi</th>
                  <th className="px-3 py-2.5 font-semibold">Entitas</th>
                  <th className="px-4 py-2.5 font-semibold">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/15">
                    <td className="px-4 py-2 whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString("id-ID", {
                        day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
                      })}
                    </td>
                    <td className="px-3 py-2">
                      <p className="font-medium">{r.user?.name ?? "Sistem"}</p>
                      {r.user?.role && (
                        <p className="text-[10px] text-muted-foreground">
                          {UserRoleLabels[r.user.role as UserRole] ?? r.user.role}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant="outline" className="text-[10px] font-mono">{r.action}</Badge>
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-medium">{r.entityType}</span>
                      {r.entityId && <span className="text-[10px] font-mono text-muted-foreground ml-1.5">#{r.entityId.slice(0, 8)}</span>}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-muted-foreground">{r.ipAddress || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {payload && payload.totalPages > 1 && (
              <div className="px-4 py-3 border-t flex items-center justify-between text-xs print:hidden">
                <span className="text-muted-foreground">
                  Halaman {payload.page} dari {payload.totalPages}
                </span>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Sebelumnya
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={page >= payload.totalPages} onClick={() => setPage((p) => p + 1)}>
                    Berikutnya <ChevronRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Helpers UI ───────────────────────────────────────────────────────────────
function KpiCard({ label, value, sub, accent = "text-foreground" }: { label: string; value: string | number; sub?: string; accent?: string }) {
  return (
    <Card>
      <CardContent className="p-3.5">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-2xl font-bold tabular-nums mt-0.5 ${accent}`}>{value}</p>
        {sub && <p className="text-[11px] text-muted-foreground mt-0.5">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function LoadingState() {
  return (
    <div className="flex justify-center py-14">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="py-12 text-center space-y-1">
      <FileText className="h-9 w-9 text-muted-foreground/30 mx-auto" />
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function ReportsPage() {
  const { isSuperAdmin } = usePermissions();
  const scopedLocationId = useAuthStore((s) => s.user?.locationId ?? null);
  const [activeTab, setActiveTab] = useState<ReportTab>("executive");
  const [selectedLocation, setSelectedLocation] = useState("");

  const { data: locRes } = useLocationOptions(!scopedLocationId);
  const locationOptions = useMemo<SearchableSelectOption[]>(
    () => [
      { value: "", label: "Semua Titik Lokasi" },
      ...(locRes?.data ?? []).map((l) => ({ value: l.id, label: `${l.code} · ${l.name}` })),
    ],
    [locRes],
  );

  const effectiveLocationId = scopedLocationId || selectedLocation || undefined;

  const tabs: Array<{ id: ReportTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "executive", label: "Eksekutif", icon: BarChart3 },
    { id: "locations", label: "Titik Lokasi", icon: MapPin },
    { id: "berita-acara", label: "Berita Acara", icon: FileCheck2 },
    { id: "logistics", label: "Logistik", icon: Truck },
    { id: "installations", label: "Instalasi", icon: Wrench },
    { id: "incidents", label: "Insiden & SLA", icon: AlertTriangle },
    ...(isSuperAdmin ? [{ id: "audit-log" as const, label: "Audit Log", icon: Shield }] : []),
  ];

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Pusat Laporan</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Laporan terpadu pelaksanaan seleksi berbasis data langsung dan siap ekspor CSV / cetak
          </p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          {!scopedLocationId && activeTab !== "audit-log" && (
            <div className="w-56">
              <SearchableSelect
                options={locationOptions}
                value={selectedLocation}
                onValueChange={setSelectedLocation}
                placeholder="Filter titik lokasi..."
                searchPlaceholder="Cari lokasi..."
              />
            </div>
          )}
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4 mr-1.5" /> Cetak
          </Button>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-1 border-b overflow-x-auto print:hidden">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                active
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Report Content */}
      {activeTab === "executive" && <ExecutiveTab locationId={effectiveLocationId} />}
      {activeTab === "locations" && <LocationsTab locationId={effectiveLocationId} />}
      {activeTab === "berita-acara" && <BeritaAcaraTab locationId={effectiveLocationId} />}
      {activeTab === "logistics" && <LogisticsTab locationId={effectiveLocationId} />}
      {activeTab === "installations" && <InstallationsTab locationId={effectiveLocationId} />}
      {activeTab === "incidents" && <IncidentsTab locationId={effectiveLocationId} />}
      {activeTab === "audit-log" && isSuperAdmin && <AuditLogTab />}
    </div>
  );
}
