'use client';

import { useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Users, ChevronDown, ChevronUp,
  CalendarDays, CheckCircle2, XCircle, Phone,
  AlertCircle, Loader2, Download, ClipboardList, MapPin,
  FileUp, Eye, ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  PersonnelRole, PersonnelRoleLabels, PersonnelRoleColors,
} from "@/types/enums";
import {
  usePersonnel, usePersonnelAttendance, useAllPersonnelAttendance,
  useUpsertAttendance, useDeleteAttendance, usePermissions,
  usePersonnelSummary, usePersonnelRequirements, useLocationOptions,
} from "@/lib/hooks";
import type { LocationOption, Personnel, PersonnelAttendance } from "@/types/models";
import type { PersonnelRequirement } from "@/lib/api/master-data";
import { todayDateInput, toDateInputValue, readFileAsDataUrl } from "@/lib/format";

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────
function todayStr() {
  return todayDateInput();
}

function dateRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const cur = new Date(start);
  const last = new Date(end);
  while (cur <= last) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

function getRequirement(
  capacity: number,
  tiers: PersonnelRequirement[],
): Record<PersonnelRole, number> {
  const sorted = [...tiers].sort((a, b) => a.capacity - b.capacity);
  const match = sorted.find((t) => capacity <= t.capacity) ?? sorted[sorted.length - 1];
  return {
    [PersonnelRole.KOORDINATOR]: match?.koordinator ?? 0,
    [PersonnelRole.TENAGA_IT]: match?.tenagaIt ?? 0,
    [PersonnelRole.ELEKTRIKAL]: match?.elektrikal ?? 0,
    [PersonnelRole.TENAGA_SARPRAS]: match?.sarpras ?? 0,
    [PersonnelRole.PENGAWAS_INSTANSI]: 0,
  };
}

function isSameDay(isoDate: string, ymd: string): boolean {
  return isoDate.slice(0, 10) === ymd;
}

// ─────────────────────────────────────────────────────────────
// Export CSV rekap presensi
// ─────────────────────────────────────────────────────────────
function exportAttendanceCSV(
  location: LocationOption,
  personnel: Personnel[],
  allAttendance: PersonnelAttendance[],
  dates: string[],
) {
  const header = ["Nama", "Posisi", "Telepon", ...dates.map((d) => formatDate(d)), "Total Hadir", "Total Hari"];
  const rows = personnel.map((p) => {
    let totalHadir = 0;
    const cols = dates.map((d) => {
      const att = allAttendance.find((a) => a.personnelId === p.id && isSameDay(a.date, d));
      if (att?.present) {
        totalHadir++;
        return "Hadir";
      }
      if (att && !att.present) return "Tidak Hadir";
      return "-";
    });
    return [
      `"${p.name.replace(/"/g, '""')}"`,
      `"${PersonnelRoleLabels[p.role]}"`,
      `"${p.phone ?? "-"}"`,
      ...cols,
      String(totalHadir),
      String(dates.length),
    ];
  });
  const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Presensi_${location.code}_${location.name.replace(/\s+/g, "_")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─────────────────────────────────────────────────────────────
// Kartu Presensi per Lokasi (murni absensi & rekap)
// ─────────────────────────────────────────────────────────────
function LocationAttendanceCard({ location }: { location: LocationOption }) {
  const { canManageField: canWrite } = usePermissions();
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<"harian" | "rekap">("harian");
  const [selectedDate, setSelectedDate] = useState(() => {
    const t = todayStr();
    const s = toDateInputValue(location.startDate);
    const e = toDateInputValue(location.endDate);
    if (s && t < s) return s;
    if (e && t > e) return e;
    return t;
  });
  const [proofView, setProofView] = useState<{ att: PersonnelAttendance; name: string } | null>(null);

  const { data: personnelRes } = usePersonnel(location.id);
  const { data: attendanceRes } = usePersonnelAttendance(location.id, selectedDate);
  const { data: allAttendanceRes } = useAllPersonnelAttendance(location.id, expanded && activeTab === "rekap");
  const { data: requirementsRes } = usePersonnelRequirements();
  const upsertAttendance = useUpsertAttendance();
  const deleteAttendance = useDeleteAttendance();

  const personnel: Personnel[] = personnelRes?.data ?? [];
  const attendance: PersonnelAttendance[] = attendanceRes?.data ?? [];
  const allAttendance: PersonnelAttendance[] = allAttendanceRes?.data ?? [];

  const dates = location.startDate && location.endDate
    ? dateRange(location.startDate, location.endDate)
    : [];

  const dateInRange = (!location.startDate || selectedDate >= toDateInputValue(location.startDate))
    && (!location.endDate || selectedDate <= toDateInputValue(location.endDate));

  const requirement = getRequirement(location.capacity, requirementsRes?.data ?? []);
  const roleOrder: PersonnelRole[] = [
    PersonnelRole.KOORDINATOR,
    PersonnelRole.TENAGA_IT,
    PersonnelRole.ELEKTRIKAL,
    PersonnelRole.TENAGA_SARPRAS,
    PersonnelRole.PENGAWAS_INSTANSI,
  ];
  const sortedPersonnel = useMemo(
    () => [...personnel].sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role)),
    [personnel],
  );

  const reqFulfilled: Record<PersonnelRole, number> = {
    [PersonnelRole.KOORDINATOR]: personnel.filter((p) => p.role === PersonnelRole.KOORDINATOR).length,
    [PersonnelRole.TENAGA_IT]: personnel.filter((p) => p.role === PersonnelRole.TENAGA_IT).length,
    [PersonnelRole.ELEKTRIKAL]: personnel.filter((p) => p.role === PersonnelRole.ELEKTRIKAL).length,
    [PersonnelRole.TENAGA_SARPRAS]: personnel.filter((p) => p.role === PersonnelRole.TENAGA_SARPRAS).length,
    [PersonnelRole.PENGAWAS_INSTANSI]: personnel.filter((p) => p.role === PersonnelRole.PENGAWAS_INSTANSI).length,
  };
  const totalRequired = Object.values(requirement).reduce((s, n) => s + n, 0);

  const attendanceMap = useMemo(() => {
    const m: Record<string, PersonnelAttendance> = {};
    for (const a of attendance) m[a.personnelId] = a;
    return m;
  }, [attendance]);

  const presentCount = personnel.filter((p) => attendanceMap[p.id]?.present).length;

  const handleProofFile = async (person: Personnel, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran file maksimal 5 MB");
      return;
    }
    try {
      const fileUrl = await readFileAsDataUrl(file);
      if (!fileUrl) return;
      upsertAttendance.mutate(
        {
          personnelId: person.id,
          locationId: location.id,
          date: selectedDate,
          present: true,
          fileUrl,
          fileName: file.name,
        },
        { onSuccess: () => toast.success(`Bukti kehadiran ${person.name} tersimpan`) },
      );
    } catch {
      toast.error("Gagal membaca file");
    }
  };

  const handleDeleteProof = (person: Personnel) => {
    const att = attendanceMap[person.id];
    if (!att) return;
    deleteAttendance.mutate(att.id, {
      onSuccess: () => toast.success(`Bukti kehadiran ${person.name} dihapus`),
    });
  };

  return (
    <Card className="overflow-hidden">
      {/* Header */}
      <div
        className="px-5 py-4 flex items-center justify-between gap-4 cursor-pointer hover:bg-muted/20 transition-colors"
        onClick={() => setExpanded((e) => !e)}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <MapPin className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-sm truncate">{location.name}</p>
              <Badge variant="outline" className="text-[10px] font-mono py-0">{location.code}</Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">{location.city} · Kapasitas {location.capacity} peserta/sesi</p>
            {location.startDate && location.endDate && (
              <p className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                <CalendarDays className="h-2.5 w-2.5" />
                {formatDate(location.startDate)} – {formatDate(location.endDate)}
                <span className="text-muted-foreground/70">
                  ({Math.round((new Date(location.endDate).getTime() - new Date(location.startDate).getTime()) / 86400000) + 1} hari)
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="hidden sm:flex items-center gap-4">
            <div className="text-right">
              <p className={`text-base font-bold tabular-nums leading-none ${
                personnel.length >= totalRequired && totalRequired > 0
                  ? "text-emerald-600"
                  : personnel.length > 0
                  ? "text-amber-600"
                  : "text-muted-foreground"
              }`}>
                {personnel.length}<span className="text-muted-foreground/60 font-medium text-xs">/{totalRequired}</span>
              </p>
              <p className="text-[10px] text-muted-foreground mt-1 uppercase tracking-wide">Tenaga Teknis</p>
            </div>
            {personnel.length > 0 && (
              <>
                <div className="h-7 w-px bg-border" />
                <div className="text-right">
                  <p className={`text-base font-bold tabular-nums leading-none ${
                    presentCount === personnel.length ? "text-emerald-600" : presentCount > 0 ? "text-amber-600" : "text-muted-foreground"
                  }`}>
                    {presentCount}<span className="text-muted-foreground/60 font-medium text-xs">/{personnel.length}</span>
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-1 uppercase tracking-wide">Hadir</p>
                </div>
              </>
            )}
          </div>
          {expanded ? <ChevronUp className="h-5 w-5 text-muted-foreground" /> : <ChevronDown className="h-5 w-5 text-muted-foreground" />}
        </div>
      </div>

      {/* Expanded */}
      {expanded && (
        <div className="border-t">
          {/* Tab bar */}
          <div className="px-5 pt-3 pb-0 bg-muted/10 border-b flex items-center justify-between gap-3 flex-wrap">
            <div className="flex gap-1">
              {(["harian", "rekap"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-2 text-xs font-semibold rounded-t border-b-2 transition-colors ${
                    activeTab === tab
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab === "harian" ? (
                    <span className="flex items-center gap-1.5"><CalendarDays className="h-3 w-3" />Presensi Harian</span>
                  ) : (
                    <span className="flex items-center gap-1.5"><ClipboardList className="h-3 w-3" />Rekap &amp; Unduh</span>
                  )}
                </button>
              ))}
            </div>
            {canWrite && (
              <div className="mb-1.5">
                <Link href={`/personnel?locationId=${location.id}`}>
                  <Button size="sm" variant="outline" className="h-7 text-xs">
                    <Users className="h-3 w-3 mr-1" /> Kelola Tim
                    <ExternalLink className="h-2.5 w-2.5 ml-1 opacity-70" />
                  </Button>
                </Link>
              </div>
            )}
          </div>

          {/* Requirement warning */}
          {Object.values(PersonnelRole).some((r) => reqFulfilled[r] < requirement[r]) && (
            <div className="px-5 py-2 bg-amber-50 border-b flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                <p className="text-[11px] text-amber-700">
                  Kekurangan Tenaga Teknis: {Object.values(PersonnelRole)
                    .filter((r) => reqFulfilled[r] < requirement[r])
                    .map((r) => `${PersonnelRoleLabels[r]} ${reqFulfilled[r]}/${requirement[r]}`)
                    .join(", ")}
                </p>
              </div>
              {canWrite && (
                <Link href={`/personnel?locationId=${location.id}`} className="text-[11px] font-medium text-amber-800 hover:underline">
                  Atur di Tenaga Teknis →
                </Link>
              )}
            </div>
          )}

          {/* ── TAB: Presensi Harian ── */}
          {activeTab === "harian" && (
            <>
              <div className="px-5 py-3 bg-muted/5 border-b flex items-center gap-2 flex-wrap">
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                <Label className="text-[10px] font-bold text-muted-foreground uppercase">Tanggal</Label>
                <Input
                  type="date"
                  value={selectedDate}
                  min={toDateInputValue(location.startDate) || undefined}
                  max={toDateInputValue(location.endDate) || undefined}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="h-7 text-xs w-36"
                />
                {!dateInRange && (
                  <span className="text-[11px] text-amber-600">
                    Tanggal di luar jadwal pelaksanaan lokasi
                  </span>
                )}
              </div>

              {sortedPersonnel.length === 0 ? (
                <div className="px-5 py-8 text-center space-y-2">
                  <p className="text-sm text-muted-foreground">
                    Belum ada Tenaga Teknis ditugaskan di lokasi ini.
                  </p>
                  {canWrite && (
                    <Link href={`/personnel?locationId=${location.id}`}>
                      <Button size="sm" variant="outline" className="h-7 text-xs">
                        <Users className="h-3 w-3 mr-1" /> Tugaskan dari Menu Tenaga Teknis
                      </Button>
                    </Link>
                  )}
                </div>
              ) : (
                <div className="divide-y">
                  {sortedPersonnel.map((p) => {
                    const att = attendanceMap[p.id];
                    const hadir = !!att?.present;
                    return (
                      <div key={p.id} className="px-5 py-3 flex items-center gap-3">
                        <div className={`shrink-0 p-1 ${hadir ? "text-emerald-600" : "text-gray-300"}`}>
                          {hadir ? <CheckCircle2 className="h-5 w-5" />
                            : <div className="h-5 w-5 rounded-full border-2 border-gray-300" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-medium">{p.name}</p>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${PersonnelRoleColors[p.role]}`}>
                              {PersonnelRoleLabels[p.role]}
                            </span>
                          </div>
                          {p.phone && (
                            <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                              <Phone className="h-3 w-3" />{p.phone}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {hadir ? (
                            <>
                              <button
                                onClick={() => att?.fileUrl && setProofView({ att, name: p.name })}
                                disabled={!att?.fileUrl}
                                title={att?.fileUrl ? "Lihat bukti kehadiran" : undefined}
                                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 transition-colors ${
                                  att?.fileUrl ? "hover:bg-emerald-100 cursor-pointer" : "cursor-default"
                                }`}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Hadir
                                {att?.fileUrl && <Eye className="h-3 w-3 opacity-60" />}
                              </button>
                              {canWrite && att && (
                                <button
                                  className="p-1.5 rounded hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600"
                                  title="Hapus bukti kehadiran"
                                  onClick={() => handleDeleteProof(p)}
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          ) : canWrite && dateInRange ? (
                            <label className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-[11px] font-medium text-muted-foreground hover:text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50 cursor-pointer transition-colors">
                              <FileUp className="h-3 w-3" />
                              Upload Bukti
                              <input
                                type="file"
                                accept="image/*,.pdf"
                                className="sr-only"
                                onChange={(e) => handleProofFile(p, e)}
                              />
                            </label>
                          ) : (
                            <span className="text-[11px] text-muted-foreground/60">Belum ada bukti</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ── TAB: Rekap & Unduh ── */}
          {activeTab === "rekap" && (
            <>
              {!location.startDate || !location.endDate ? (
                <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                  Atur tanggal mulai dan selesai di pengaturan lokasi untuk melihat rekap.
                </div>
              ) : sortedPersonnel.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                  Belum ada Tenaga Teknis ditugaskan di lokasi ini.
                </div>
              ) : (
                <>
                  <div className="px-5 py-3 bg-muted/5 border-b flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-xs text-muted-foreground">
                      Rekap presensi {formatDate(location.startDate)} – {formatDate(location.endDate)} ({dates.length} hari)
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => exportAttendanceCSV(location, sortedPersonnel, allAttendance, dates)}
                    >
                      <Download className="h-3 w-3 mr-1" /> Unduh CSV
                    </Button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-muted/20 border-b">
                          <th className="text-left px-4 py-2.5 font-bold text-muted-foreground uppercase text-[10px] sticky left-0 bg-muted/20 min-w-40">Nama</th>
                          <th className="text-left px-3 py-2.5 font-bold text-muted-foreground uppercase text-[10px] min-w-28">Posisi</th>
                          {dates.map((d) => (
                            <th key={d} className="px-2 py-2.5 font-bold text-muted-foreground text-[10px] text-center min-w-14">
                              {formatDate(d)}
                            </th>
                          ))}
                          <th className="px-3 py-2.5 font-bold text-muted-foreground uppercase text-[10px] text-center min-w-16">Hadir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {sortedPersonnel.map((p) => {
                          const totalHadir = dates.filter((d) =>
                            allAttendance.find((a) => a.personnelId === p.id && isSameDay(a.date, d) && a.present),
                          ).length;
                          return (
                            <tr key={p.id} className="hover:bg-muted/10">
                              <td className="px-4 py-2 font-medium sticky left-0 bg-white">{p.name}</td>
                              <td className="px-3 py-2">
                                <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${PersonnelRoleColors[p.role]}`}>
                                  {PersonnelRoleLabels[p.role]}
                                </span>
                              </td>
                              {dates.map((d) => {
                                const att = allAttendance.find((a) => a.personnelId === p.id && isSameDay(a.date, d));
                                return (
                                  <td key={d} className="px-2 py-2 text-center">
                                    {att?.present === true
                                      ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 mx-auto" />
                                      : att?.present === false
                                      ? <XCircle className="h-3.5 w-3.5 text-red-400 mx-auto" />
                                      : <span className="text-gray-300">—</span>}
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2 text-center font-bold">
                                <span className={totalHadir === dates.length ? "text-emerald-600" : totalHadir === 0 ? "text-red-500" : "text-amber-600"}>
                                  {totalHadir}/{dates.length}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-muted/20 border-t font-bold">
                          <td className="px-4 py-2 text-[11px] sticky left-0 bg-muted/20" colSpan={2}>Total Hadir</td>
                          {dates.map((d) => {
                            const n = allAttendance.filter((a) => isSameDay(a.date, d) && a.present).length;
                            return (
                              <td key={d} className="px-2 py-2 text-center text-[11px]">
                                <span className={n === sortedPersonnel.length && n > 0 ? "text-emerald-600" : n === 0 ? "text-gray-400" : "text-amber-600"}>
                                  {n}/{sortedPersonnel.length}
                                </span>
                              </td>
                            );
                          })}
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </>
              )}
            </>
          )}

          {/* Requirement summary bar */}
          <div className="px-5 py-2.5 bg-muted/10 border-t flex items-center flex-wrap gap-x-4 gap-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Formasi
            </span>
            {roleOrder.map((r) => (
              <div key={r} className="flex items-center gap-1.5">
                <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${PersonnelRoleColors[r]}`}>
                  {PersonnelRoleLabels[r]}
                </span>
                <span className={`text-[10px] font-bold tabular-nums ${reqFulfilled[r] >= requirement[r] ? "text-emerald-600" : "text-amber-600"}`}>
                  {reqFulfilled[r]}/{requirement[r]}
                </span>
                {reqFulfilled[r] >= requirement[r] && <CheckCircle2 className="h-3 w-3 text-emerald-500" />}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Viewer bukti kehadiran (gambar inline, PDF via iframe) */}
      <Dialog open={!!proofView} onOpenChange={(v) => { if (!v) setProofView(null); }}>
        <DialogContent centered className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">Bukti Kehadiran — {proofView?.name}</DialogTitle>
            <p className="text-xs text-muted-foreground font-mono">
              {proofView?.att.date && new Date(proofView.att.date).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
              {proofView?.att.fileName ? ` — ${proofView.att.fileName}` : ""}
            </p>
          </DialogHeader>
          {proofView?.att.fileUrl?.startsWith("data:image") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={proofView.att.fileUrl} alt={proofView.att.fileName ?? "Bukti kehadiran"} className="max-h-[70vh] w-full object-contain rounded-md border" />
          ) : proofView?.att.fileUrl ? (
            <iframe src={proofView.att.fileUrl} title={proofView.att.fileName ?? "Bukti kehadiran"} className="h-[70vh] w-full rounded-md border" />
          ) : null}
          <DialogFooter>
            {proofView?.att.fileUrl && (
              <a href={proofView.att.fileUrl} download={proofView.att.fileName ?? "bukti-kehadiran"}>
                <Button variant="outline" size="sm"><Download className="h-4 w-4 mr-1" /> Unduh</Button>
              </a>
            )}
            <Button size="sm" onClick={() => setProofView(null)}>Tutup</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────
// Halaman utama
// ─────────────────────────────────────────────────────────────
export default function AttendancePage() {
  const { canManageField: canWrite } = usePermissions();
  const [search, setSearch] = useState("");
  const { data: locRes, isLoading: locLoading } = useLocationOptions();
  const { data: summaryRes } = usePersonnelSummary();

  const locations: LocationOption[] = useMemo(() => {
    const all = locRes?.data ?? [];
    if (!search) return all;
    const q = search.toLowerCase();
    return all.filter((l) => l.name.toLowerCase().includes(q) || l.city.toLowerCase().includes(q));
  }, [locRes, search]);

  const summary = summaryRes?.data;
  const activeLocationsCount = (locRes?.data ?? []).filter((l) => l.startDate && l.endDate).length;

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Presensi Tenaga Teknis</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Pencatatan kehadiran harian dan rekap presensi per titik lokasi. Pendaftaran &amp; penugasan personel dikelola di menu Tenaga Teknis.
          </p>
        </div>
        {canWrite && (
          <Link href="/personnel">
            <Button size="sm" variant="outline">
              <Users className="h-4 w-4 mr-2" /> Kelola Tenaga Teknis
            </Button>
          </Link>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Tenaga Teknis</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{summary?.total ?? 0}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {summary?.assigned ?? 0} ditugaskan · {summary?.unassigned ?? 0} cadangan
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Hadir Hari Ini</p>
            <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary?.presentToday ?? 0}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Dari {summary?.assigned ?? 0} personel bertugas</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Lokasi Terjadwal</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{activeLocationsCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Dari {(locRes?.data ?? []).length} titik lokasi</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Tingkat Kehadiran</p>
            <p className="text-2xl font-bold tabular-nums mt-1">
              {summary?.assigned ? Math.round(((summary.presentToday ?? 0) / summary.assigned) * 100) : 0}%
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Hari ini</p>
          </CardContent>
        </Card>
      </div>

      {/* Search */}
      <div className="max-w-sm">
        <Input
          placeholder="Cari nama lokasi atau kota..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Location cards */}
      {locLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : locations.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Tidak ada titik lokasi ditemukan.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {locations.map((loc) => (
            <LocationAttendanceCard key={loc.id} location={loc} />
          ))}
        </div>
      )}
    </div>
  );
}
