"use client";

import { ListPagination, useListPage, useDebouncedSearch } from "@/components/list-pagination";
import { useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SearchableSelect, type SearchableSelectOption } from "@/components/ui/searchable-select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import Link from "next/link";
import {
  Search, MapPin, Users, Plus, Pencil, Trash2, Eye, MoreVertical, Loader2, ListChecks,
  Info, Navigation, Building2, Globe, CalendarDays, AlertTriangle, ExternalLink, RotateCcw, UserCheck
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { locationStatusTextColors } from "@/lib/status-colors";
import { LocationStatusLabels, LocationStatus, StagePhaseLabels } from "@/types/enums";
import type { Location } from "@/types/models";
import { useLocations, useCreateLocation, useUpdateLocation, useDeleteLocation, usePermissions, useStagesSummary, useProvinces, useRegencies } from "@/lib/hooks";
import { useAuthStore } from "@/lib/stores/auth";
import { formatDate, formatDateShort, toDateInputValue } from "@/lib/format";

const EMPTY_FORM: Omit<Location, "id" | "createdAt" | "updatedAt"> = {
  code: "",
  name: "",
  province: "",
  city: "",
  address: "",
  latitude: 0,
  longitude: 0,
  status: LocationStatus.PREPARATION,
  capacity: 100,
  startDate: "",
  endDate: "",
};

const CAPACITY_OPTIONS = [100, 200, 300, 400, 500];

const STATUS_SELECT_OPTIONS: SearchableSelectOption[] = Object.entries(LocationStatusLabels).map(
  ([value, label]) => ({ value, label })
);

const CAPACITY_SELECT_OPTIONS: SearchableSelectOption[] = CAPACITY_OPTIONS.map((cap) => ({
  value: String(cap),
  label: `${cap} Peserta / Sesi`,
}));

export default function LocationsPage() {
  const router = useRouter();
  const { canUpdateLocation: canWrite, canCreateLocation, canDeleteLocation, canManageProcurement } = usePermissions();
  const scopedLocationId = useAuthStore((s) => s.user?.locationId ?? null);
  const showProcurementSource = canManageProcurement && !scopedLocationId;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<LocationStatus | "ALL">("ALL");
  const [provinceFilter, setProvinceFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "PROJECT" | "MANUAL">("ALL");

  // Dialog states
  const [formOpen, setFormOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingLocation, setDeletingLocation] = useState<Location | null>(null);
  const [viewingLocation, setViewingLocation] = useState<Location | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [latInput, setLatInput] = useState("");
  const [lngInput, setLngInput] = useState("");

  const debounced = useDebouncedSearch(search);
  const [page, setPage] = useListPage(`${debounced}:${statusFilter}:${provinceFilter}:${sourceFilter}`);
  const { data: response, isLoading, isError, refetch } = useLocations({
    page, limit: 20,
    ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
    ...(provinceFilter !== "ALL" ? { province: provinceFilter } : {}),
    ...(showProcurementSource && sourceFilter !== "ALL" ? { source: sourceFilter } : {}),
    search: debounced || undefined,
  });

  // Master data wilayah: dropdown provinsi & kabupaten/kota di form + filter
  const { data: provRes } = useProvinces();
  const masterProvinces = useMemo(() => provRes?.data ?? [], [provRes]);
  const selectedProvince = masterProvinces.find((p) => p.name === form.province);
  const { data: regRes } = useRegencies(
    { provinceId: selectedProvince?.id },
    !!selectedProvince
  );
  const regencyOptions = useMemo(
    () => (selectedProvince ? (regRes?.data ?? []) : []),
    [selectedProvince, regRes]
  );

  const provinceFilterSelectOptions = useMemo<SearchableSelectOption[]>(
    () => [
      { value: "ALL", label: "Semua Provinsi" },
      ...masterProvinces.map((p) => ({ value: p.name, label: p.name, keywords: p.code })),
    ],
    [masterProvinces]
  );
  // Nilai lama yang tidak ada di master data tetap ditampilkan agar edit tidak kehilangan data
  const provinceSelectOptions = useMemo<SearchableSelectOption[]>(
    () => [
      ...(form.province && !masterProvinces.some((p) => p.name === form.province)
        ? [{ value: form.province, label: form.province }]
        : []),
      ...masterProvinces.map((p) => ({ value: p.name, label: p.name, keywords: p.code })),
    ],
    [masterProvinces, form.province]
  );
  const citySelectOptions = useMemo<SearchableSelectOption[]>(
    () => [
      ...(form.city && !regencyOptions.some((r) => r.name === form.city)
        ? [{ value: form.city, label: form.city }]
        : []),
      ...regencyOptions.map((r) => ({ value: r.name, label: r.name, keywords: r.code })),
    ],
    [regencyOptions, form.city]
  );

  const createLocation = useCreateLocation();
  const updateLocation = useUpdateLocation();
  const deleteLocation = useDeleteLocation();

  const locations = response?.data ?? [];
  const filtered = locations;

  // Ringkasan tahapan per lokasi untuk progress bar di kartu
  const { data: stagesSummaryRes } = useStagesSummary();
  const stageMap = useMemo(
    () =>
      Object.fromEntries(
        (Array.isArray(stagesSummaryRes?.data) ? stagesSummaryRes.data : []).map((s) => [s.locationId, s])
      ),
    [stagesSummaryRes]
  );

  const parsedLat = latInput.trim() === "" ? 0 : Number(latInput);
  const parsedLng = lngInput.trim() === "" ? 0 : Number(lngInput);
  const isLatInvalid = latInput.trim() !== "" && (Number.isNaN(parsedLat) || parsedLat < -90 || parsedLat > 90);
  const isLngInvalid = lngInput.trim() !== "" && (Number.isNaN(parsedLng) || parsedLng < -180 || parsedLng > 180);
  const isDateRangeInvalid = Boolean(
    form.startDate && form.endDate && new Date(form.endDate).getTime() < new Date(form.startDate).getTime()
  );

  const openCreate = useCallback(() => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setLatInput("");
    setLngInput("");
    setFormOpen(true);
  }, []);

  const openEdit = useCallback((loc: Location) => {
    setEditingId(loc.id);
    setForm({
      code: loc.code,
      name: loc.name,
      province: loc.province,
      city: loc.city,
      address: loc.address,
      latitude: loc.latitude,
      longitude: loc.longitude,
      status: loc.status,
      capacity: loc.capacity,
      // Backend mengirim ISO datetime penuh; <input type="date"> hanya menerima yyyy-MM-dd
      startDate: toDateInputValue(loc.startDate),
      endDate: toDateInputValue(loc.endDate),
    });
    setLatInput(loc.latitude !== undefined && loc.latitude !== null ? String(loc.latitude) : "");
    setLngInput(loc.longitude !== undefined && loc.longitude !== null ? String(loc.longitude) : "");
    setFormOpen(true);
  }, []);

  const openDetail = useCallback((loc: Location) => {
    setViewingLocation(loc);
    setDetailOpen(true);
  }, []);

  const openDelete = useCallback((loc: Location) => {
    setDeletingLocation(loc);
    setDeleteOpen(true);
  }, []);

  const canSubmitForm =
    Boolean(form.code.trim() && form.name.trim() && form.province && form.city && form.address.trim()) &&
    !isLatInvalid &&
    !isLngInvalid &&
    !isDateRangeInvalid &&
    !createLocation.isPending &&
    !updateLocation.isPending;

  const handleSave = useCallback(() => {
    if (!canSubmitForm) return;
    const payload = {
      ...form,
      code: form.code.trim(),
      name: form.name.trim(),
      address: form.address.trim(),
      latitude: parsedLat,
      longitude: parsedLng,
    };
    if (editingId) {
      updateLocation.mutate({ id: editingId, data: payload }, {
        onSuccess: () => { setFormOpen(false); setEditingId(null); },
      });
    } else {
      createLocation.mutate(payload, {
        onSuccess: () => { setFormOpen(false); },
      });
    }
  }, [canSubmitForm, form, parsedLat, parsedLng, editingId, createLocation, updateLocation]);

  const handleDelete = useCallback(() => {
    if (!deletingLocation || deleteLocation.isPending) return;
    deleteLocation.mutate(deletingLocation.id, {
      onSuccess: () => { setDeleteOpen(false); setDeletingLocation(null); },
    });
  }, [deletingLocation, deleteLocation]);

  const hasActiveFilters = Boolean(search.trim() || statusFilter !== "ALL" || provinceFilter !== "ALL");
  const resetFilters = () => {
    setSearch("");
    setStatusFilter("ALL");
    setProvinceFilter("ALL");
  };

  const updateForm = (field: string, value: string | number | LocationStatus) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Titik Lokasi</h1>
          <p className="text-muted-foreground text-sm mt-1">Kelola seluruh lokasi pelaksanaan seleksi</p>
        </div>
        {canCreateLocation && (
          <div className="flex items-center gap-2 flex-wrap">
            {showProcurementSource && (
              <Link href="/projects">
                <Button size="sm" variant="outline">
                  <Building2 className="h-4 w-4 mr-1.5" />
                  Aktivasi dari Proyek
                </Button>
              </Link>
            )}
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1.5" />
              Tambah Lokasi Manual
            </Button>
          </div>
        )}
      </div>

      {/* Error Banner */}
      {isError && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs md:text-sm text-red-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>Gagal memuat daftar titik lokasi. Periksa koneksi lalu coba lagi.</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()} className="h-7 bg-white border-red-300 text-red-700 hover:bg-red-100 text-xs self-start sm:self-auto">
            Coba lagi
          </Button>
        </div>
      )}

      {/* Stats (clickable quick status filter) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: "Total", filterValue: "ALL" as const, count: response?.summary?.total ?? 0, color: "text-foreground" },
          { label: "Siap", filterValue: LocationStatus.READY, count: response?.summary?.byStatus?.[LocationStatus.READY] ?? 0, color: "text-emerald-600" },
          { label: "Instalasi", filterValue: LocationStatus.INSTALLATION_IN_PROGRESS, count: response?.summary?.byStatus?.[LocationStatus.INSTALLATION_IN_PROGRESS] ?? 0, color: "text-amber-600" },
          { label: "Persiapan", filterValue: LocationStatus.PREPARATION, count: response?.summary?.byStatus?.[LocationStatus.PREPARATION] ?? 0, color: "text-slate-600" },
          { label: "Ditutup", filterValue: LocationStatus.CLOSED, count: response?.summary?.byStatus?.[LocationStatus.CLOSED] ?? 0, color: "text-slate-400" },
        ].map((item) => {
          const isSelected = statusFilter === item.filterValue;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setStatusFilter(item.filterValue)}
              className="text-left"
            >
              <Card className={`py-3 transition-colors hover:border-primary/40 ${isSelected ? "border-primary ring-1 ring-primary/20" : ""}`}>
                <CardContent className="p-0 text-center">
                  <p className={`text-2xl font-bold tabular-nums ${item.color}`}>{item.count}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{item.label}</p>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Cari lokasi, provinsi, atau kode..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <SearchableSelect
          options={provinceFilterSelectOptions}
          value={provinceFilter}
          onValueChange={(v) => setProvinceFilter(v || "ALL")}
          searchPlaceholder="Cari provinsi..."
          className="sm:w-52"
        />
        {showProcurementSource && (
          <div className="flex gap-1.5 shrink-0">
            {([
              { key: "ALL", label: "Semua Sumber" },
              { key: "PROJECT", label: "Proyek" },
              { key: "MANUAL", label: "Manual" },
            ] as const).map((opt) => (
              <Button
                key={opt.key}
                variant={sourceFilter === opt.key ? "default" : "outline"}
                size="sm"
                onClick={() => setSourceFilter(opt.key)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        )}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Button variant={statusFilter === "ALL" ? "default" : "outline"} size="sm" onClick={() => setStatusFilter("ALL")}>Semua</Button>
          {Object.entries(LocationStatusLabels).map(([key, label]) => (
            <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => setStatusFilter(key as LocationStatus)}>{label}</Button>
          ))}
        </div>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {/* Location Cards */}
      {!isLoading && <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((location) => {
          const stage = stageMap[location.id];
          const stagePct = stage && stage.totalPhases > 0
            ? Math.round((stage.completedPhases / stage.totalPhases) * 100)
            : 0;
          return (
          <Card key={location.id} className="hover:shadow-md transition-shadow group">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-mono text-muted-foreground">{location.code}</span>
                    <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${locationStatusTextColors[location.status]}`}>
                      {LocationStatusLabels[location.status]}
                    </Badge>
                    {showProcurementSource && (
                      location.projectLocation?.project ? (
                        <Link
                          href={`/projects/detail?id=${location.projectLocation.project.id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0 text-[10px] font-medium text-blue-700 hover:bg-blue-100 transition-colors"
                          title={`Aktivasi dari proyek ${location.projectLocation.project.name}`}
                        >
                          Proyek {location.projectLocation.project.code}
                        </Link>
                      ) : (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-slate-50 text-slate-600 border-slate-200">
                          Manual
                        </Badge>
                      )
                    )}
                  </div>
                  <Link href={`/locations/detail?id=${location.id}`}>
                    <h3 className="text-sm font-semibold mt-1.5 truncate hover:text-primary hover:underline">{location.name}</h3>
                  </Link>
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">{location.address}</p>
                </div>
                <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`Menu aksi ${location.name}`}
                  className="h-8 w-8 p-0 opacity-100 sm:opacity-70 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity rounded-md hover:bg-accent inline-flex items-center justify-center shrink-0"
                >
                  <MoreVertical className="h-4 w-4" />
                </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onClick={() => router.push(`/locations/detail?id=${location.id}`)}>
                      <ListChecks className="h-4 w-4 mr-2" />
                      Tahapan Pekerjaan
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openDetail(location)}>
                      <Eye className="h-4 w-4 mr-2" />
                      Info Singkat
                    </DropdownMenuItem>
                    {canWrite && (
                      <DropdownMenuItem onClick={() => openEdit(location)}>
                        <Pencil className="h-4 w-4 mr-2" />
                        Edit
                      </DropdownMenuItem>
                    )}
                    {canDeleteLocation && (
                      <DropdownMenuItem
                        onClick={() => openDelete(location)}
                        className="text-red-600 focus:text-red-600 focus:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4 mr-2" />
                        Hapus
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {/* Progress tahapan pekerjaan */}
              {stage && (
                <div className="mt-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">
                      Tahapan: <span className="font-medium text-foreground">{StagePhaseLabels[stage.currentPhase]}</span>
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {stage.completedPhases}/{stage.totalPhases} fase
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${stagePct === 100 ? 'bg-emerald-500' : 'bg-primary'}`}
                      style={{ width: `${stagePct}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center gap-x-4 gap-y-1 flex-wrap mt-4 pt-3 border-t">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{location.city}, {location.province}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="h-3.5 w-3.5" />
                  <span>{location.capacity} peserta/sesi</span>
                </div>
                {location.startDate && location.endDate && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarDays className="h-3.5 w-3.5" />
                    <span>
                      {new Date(location.startDate).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })}
                      {" – "}
                      {formatDateShort(location.endDate)}
                    </span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
          );
        })}
      </div>}

      <ListPagination page={page} total={response?.meta?.total} totalPages={response?.meta?.totalPages} onPage={setPage} loading={isLoading} />
      {!isLoading && !isError && filtered.length === 0 && (
        <div className="text-center py-12 space-y-3">
          <MapPin className="h-12 w-12 text-muted-foreground/50 mx-auto" />
          <p className="text-muted-foreground">Tidak ada lokasi yang ditemukan</p>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={resetFilters} className="gap-1.5">
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filter
            </Button>
          )}
        </div>
      )}

      {/* ==================== CREATE / EDIT DIALOG ==================== */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-5xl max-h-[92vh] flex flex-col p-0 gap-0 border-none shadow-2xl overflow-hidden">
          <DialogHeader className="p-4 bg-primary/5 border-b flex-row items-center justify-between space-y-0 shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-lg text-primary">
                {editingId ? <Pencil className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
              </div>
              <div>
                <DialogTitle className="text-lg font-bold">{editingId ? "Perbarui Lokasi" : "Tambah Lokasi Baru"}</DialogTitle>
                <p className="text-[10px] text-muted-foreground uppercase tracking-tight font-medium">Sistem Aplikasi Pengelolaan dan Pengendalian Pelaksanaan Seleksi</p>
              </div>
            </div>
          </DialogHeader>

          {!editingId && showProcurementSource && (
            <div className="px-5 py-2.5 bg-blue-50/80 border-b border-blue-200 flex items-start justify-between gap-3 text-xs text-blue-900 shrink-0">
              <div className="flex items-start gap-2">
                <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <p>
                  Lokasi dari proyek lelang sebaiknya diaktifkan lewat{" "}
                  <Link href="/projects" className="font-semibold underline hover:text-blue-700">
                    Proyek &amp; Penawaran
                  </Link>{" "}
                  agar daftar barang, vendor pemasok, dan perbandingan RAB vs Realisasi terhubung otomatis.
                  Form ini khusus untuk titik lokasi <strong>manual / non-proyek</strong>.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 overflow-y-auto flex-1 min-h-0">
            {/* Column 1: Form Inputs (Left) */}
            <div className="md:col-span-7 p-5 md:p-6 space-y-5 md:border-r">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-primary font-bold text-[11px] uppercase tracking-wider">
                  <Building2 className="h-3.5 w-3.5" />
                  Detail Identitas & Geografis
                </div>
                
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold text-muted-foreground uppercase">Kode</Label>
                    <Input placeholder="JKT-001" className="h-9 text-sm bg-muted/20" value={form.code} onChange={(e) => updateForm("code", e.target.value)} />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label className="text-[10px] font-bold text-muted-foreground uppercase">Nama Titik Lokasi</Label>
                    <Input placeholder="Universitas Indonesia - Depok" className="h-9 text-sm bg-muted/20" value={form.name} onChange={(e) => updateForm("name", e.target.value)} />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] font-bold text-muted-foreground uppercase">Alamat Lengkap</Label>
                  <Textarea placeholder="Jl. Margonda Raya..." className="min-h-[60px] text-sm bg-muted/20 resize-none" value={form.address} onChange={(e) => updateForm("address", e.target.value)} />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold text-muted-foreground uppercase">Provinsi</Label>
                    <SearchableSelect
                      options={provinceSelectOptions}
                      value={form.province || null}
                      onValueChange={(v) => { updateForm("province", v); updateForm("city", ""); }}
                      placeholder="Pilih provinsi..."
                      searchPlaceholder="Cari provinsi..."
                      className="h-9 text-sm bg-muted/20 w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold text-muted-foreground uppercase">Kota/Kabupaten</Label>
                    <SearchableSelect
                      options={citySelectOptions}
                      value={form.city || null}
                      onValueChange={(v) => updateForm("city", v)}
                      placeholder={form.province ? "Pilih kabupaten/kota..." : "Pilih provinsi dulu"}
                      searchPlaceholder="Cari kabupaten/kota..."
                      disabled={!form.province}
                      className="h-9 text-sm bg-muted/20 w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold text-muted-foreground uppercase">Latitude (-90 s/d 90)</Label>
                    <div className="relative">
                      <Navigation className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="-6.1751"
                        className={`pl-8 h-9 text-sm bg-muted/20 ${isLatInvalid ? "border-red-500 focus-visible:ring-red-500" : ""}`}
                        value={latInput}
                        onChange={(e) => {
                          const v = e.target.value.replace(",", ".");
                          if (/^-?\d*(\.\d*)?$/.test(v)) setLatInput(v);
                        }}
                      />
                    </div>
                    {isLatInvalid && <p className="text-[10px] text-red-500">Latitude harus antara -90 dan 90</p>}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-bold text-muted-foreground uppercase">Longitude (-180 s/d 180)</Label>
                    <div className="relative">
                      <Globe className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="106.8272"
                        className={`pl-8 h-9 text-sm bg-muted/20 ${isLngInvalid ? "border-red-500 focus-visible:ring-red-500" : ""}`}
                        value={lngInput}
                        onChange={(e) => {
                          const v = e.target.value.replace(",", ".");
                          if (/^-?\d*(\.\d*)?$/.test(v)) setLngInput(v);
                        }}
                      />
                    </div>
                    {isLngInvalid && <p className="text-[10px] text-red-500">Longitude harus antara -180 dan 180</p>}
                  </div>
                </div>
              </div>
            </div>

            {/* Column 2: Status & Results (Right) */}
            <div className="md:col-span-5 p-6 space-y-6 bg-muted/5 flex flex-col">
              <div className="space-y-6 flex-1">
                <div className="space-y-1.5">
                  <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Status Pelaksanaan</Label>
                  <SearchableSelect
                    options={STATUS_SELECT_OPTIONS}
                    value={form.status as string}
                    onValueChange={(val) => updateForm("status", val as LocationStatus)}
                    className="h-10 text-sm"
                    renderOption={(o) => <span className="text-xs">{o.label}</span>}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-primary font-bold text-[11px] uppercase tracking-wider">
                    <CalendarDays className="h-3.5 w-3.5" />
                    Jadwal Seleksi
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold text-muted-foreground uppercase">Tanggal Mulai</Label>
                      <Input type="date" className="h-9 text-sm bg-muted/20" value={form.startDate ?? ""} onChange={(e) => updateForm("startDate", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold text-muted-foreground uppercase">Tanggal Selesai</Label>
                      <Input type="date" className="h-9 text-sm bg-muted/20" value={form.endDate ?? ""} onChange={(e) => updateForm("endDate", e.target.value)} />
                    </div>
                  </div>
                  {form.startDate && form.endDate && (() => {
                    const days = Math.round((new Date(form.endDate).getTime() - new Date(form.startDate).getTime()) / 86400000) + 1;
                    return days > 0 ? (
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-1">
                        <CalendarDays className="h-3 w-3" />
                        <span className="font-semibold text-foreground">{days} hari</span> pelaksanaan
                      </p>
                    ) : (
                      <p className="text-[11px] text-red-500 mt-1">Tanggal selesai harus setelah tanggal mulai</p>
                    );
                  })()}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[10px] font-bold text-primary uppercase tracking-wider">Kapasitas Peserta</Label>
                  <SearchableSelect
                    options={CAPACITY_SELECT_OPTIONS}
                    value={String(form.capacity)}
                    onValueChange={(val) => updateForm("capacity", parseInt(val || "0"))}
                    placeholder="Pilih Kapasitas..."
                    className="h-12 text-lg font-bold border-primary/20 bg-primary/5"
                    renderOption={(o) => <span className="font-semibold">{o.label}</span>}
                  />
                  <p className="text-[10px] text-muted-foreground italic mt-2 flex items-start gap-1.5 leading-tight">
                    <Info className="h-3 w-3 mt-0.5 shrink-0" />
                    Kapasitas ini akan menentukan standar operasional dan alokasi sumber daya di lokasi tersebut.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-primary/10 bg-primary/5 p-4 space-y-2">
                <div className="flex items-center gap-2 text-primary">
                  <Building2 className="h-4 w-4" />
                  <span className="text-xs font-bold uppercase tracking-tight">Konfigurasi Sistem</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Data yang Anda masukkan akan tercatat sebagai profil dasar lokasi. Detail inventaris barang lengkap (38+ item) dapat dikelola melalui menu <strong>Logistik</strong> setelah lokasi ini terdaftar.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter className="px-6 py-5 bg-muted/20 border-t flex-row sm:justify-end gap-3 shrink-0">
            <Button variant="outline" size="sm" className="h-9 px-5 text-xs" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button
              size="sm"
              className="px-6 h-9 text-xs font-bold shadow-lg shadow-primary/20"
              onClick={handleSave}
              disabled={!canSubmitForm}
            >
              {(createLocation.isPending || updateLocation.isPending) && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
              {editingId ? "Simpan Perubahan" : "Simpan Lokasi Baru"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================== DETAIL DIALOG ==================== */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-primary" />
              Detail Lokasi
            </DialogTitle>
          </DialogHeader>
          {viewingLocation && (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded">{viewingLocation.code}</span>
                <Badge variant="outline" className={`text-xs px-2 py-0.5 ${locationStatusTextColors[viewingLocation.status]}`}>
                  {LocationStatusLabels[viewingLocation.status]}
                </Badge>
              </div>
              <div>
                <h3 className="text-lg font-semibold">{viewingLocation.name}</h3>
                <p className="text-sm text-muted-foreground mt-0.5">{viewingLocation.address}</p>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-2 border-t">
                <div>
                  <p className="text-xs text-muted-foreground">Provinsi</p>
                  <p className="text-sm font-medium">{viewingLocation.province}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Kota</p>
                  <p className="text-sm font-medium">{viewingLocation.city}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Kapasitas</p>
                  <p className="text-sm font-medium">{viewingLocation.capacity} peserta</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Koordinat</p>
                  {viewingLocation.latitude !== 0 || viewingLocation.longitude !== 0 ? (
                    <a
                      href={`https://www.google.com/maps?q=${viewingLocation.latitude},${viewingLocation.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium font-mono text-primary hover:underline inline-flex items-center gap-1"
                    >
                      {viewingLocation.latitude}, {viewingLocation.longitude}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ) : (
                    <p className="text-sm text-muted-foreground">Belum diatur</p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Jadwal Seleksi</p>
                  <p className="text-sm font-medium">
                    {viewingLocation.startDate || viewingLocation.endDate
                      ? `${formatDateShort(viewingLocation.startDate)} – ${formatDateShort(viewingLocation.endDate)}`
                      : "Belum diatur"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Koordinator</p>
                  <p className="text-sm font-medium flex items-center gap-1">
                    {viewingLocation.coordinator ? (
                      <>
                        <UserCheck className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        <span className="truncate">{viewingLocation.coordinator.name}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground font-normal">Belum ditunjuk</span>
                    )}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-2 border-t">
                <div>
                  <p className="text-xs text-muted-foreground">Dibuat</p>
                  <p className="text-sm font-medium">{formatDate(viewingLocation.createdAt)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Diperbarui</p>
                  <p className="text-sm font-medium">{formatDate(viewingLocation.updatedAt)}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button variant="default" size="sm" className="flex-1" onClick={() => { setDetailOpen(false); router.push(`/locations/detail?id=${viewingLocation.id}`); }}>
                  <ListChecks className="h-4 w-4 mr-2" />
                  Tahapan Pekerjaan
                </Button>
                {canWrite && (
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => { setDetailOpen(false); openEdit(viewingLocation); }}>
                    <Pencil className="h-4 w-4 mr-2" />
                    Edit
                  </Button>
                )}
                {canDeleteLocation && (
                  <Button variant="outline" size="sm" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => { setDetailOpen(false); openDelete(viewingLocation); }}>
                    <Trash2 className="h-4 w-4 mr-2" />
                    Hapus
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ==================== DELETE CONFIRMATION DIALOG ==================== */}
      <Dialog open={deleteOpen} onOpenChange={(open) => { if (!deleteLocation.isPending) setDeleteOpen(open); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Lokasi</DialogTitle>
            <DialogDescription>
              Apakah Anda yakin ingin menghapus lokasi{" "}
              {deletingLocation ? (
                <span className="font-semibold text-foreground">
                  {deletingLocation.name} ({deletingLocation.code})
                </span>
              ) : (
                "ini"
              )}
              ? Tindakan ini tidak dapat dibatalkan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" disabled={deleteLocation.isPending} onClick={() => setDeleteOpen(false)}>Batal</Button>
            <Button variant="destructive" disabled={deleteLocation.isPending} onClick={handleDelete}>
              {deleteLocation.isPending && <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" />}
              Ya, Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}