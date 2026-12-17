"use client";

import { Suspense, useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  SearchableSelect, type SearchableSelectOption,
} from "@/components/ui/searchable-select";
import {
  ChevronDown, ChevronUp, FileText, Upload, Trash2,
  Download, Search, Loader2, FolderOpen, MapPin, Eye,
  FileCheck2, CheckCircle2, XCircle, Clock, Plus, ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  useLocationOptions, useDocuments, useCreateDocument, useDeleteDocument, usePermissions,
  useBeritaAcaraList, useCreateBeritaAcara, useApproveBeritaAcara, useRejectBeritaAcara, useDeleteBeritaAcara,
} from "@/lib/hooks";
import { formatDateShort, readFileAsDataUrl, todayDateInput } from "@/lib/format";
import type { LocationOption, DocumentEntry, BeritaAcara } from "@/types/models";
import {
  DocumentCategory, DocumentCategoryLabels, DocumentCategoryColors,
  StagePhotoCategoryLabels, StagePhotoCategoryColors,
  BeritaAcaraType, BeritaAcaraTypeLabels, BeritaAcaraTypeCodes,
  BeritaAcaraStatus, BeritaAcaraStatusLabels,
} from "@/types/enums";

// Label & warna badge sesuai sumber entri (dokumen formal vs dokumentasi tahapan).
function categoryLabel(doc: DocumentEntry): string {
  return doc.source === "STAGE_PHOTO"
    ? StagePhotoCategoryLabels[doc.category as keyof typeof StagePhotoCategoryLabels] ?? "Dokumentasi"
    : DocumentCategoryLabels[doc.category as keyof typeof DocumentCategoryLabels] ?? "Lainnya";
}
function categoryColor(doc: DocumentEntry): string {
  const map = doc.source === "STAGE_PHOTO" ? StagePhotoCategoryColors : DocumentCategoryColors;
  return (map as Record<string, string>)[doc.category] ?? "bg-muted text-muted-foreground";
}

// Pratinjau berdasarkan tipe file: data URL (dokumen base64) atau path /uploads (tahapan).
function fileKind(url: string): "image" | "pdf" | "video" | "other" {
  if (url.startsWith("data:image") || /\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(url)) return "image";
  if (url.startsWith("data:application/pdf") || /\.pdf$/i.test(url)) return "pdf";
  if (url.startsWith("data:video") || /\.(mp4|webm|ogg|mov|m4v)$/i.test(url)) return "video";
  return "other";
}
import { CreateDocumentDto } from "@/lib/api/documents";

const CATEGORY_OPTIONS: SearchableSelectOption[] = Object.values(DocumentCategory).map((c) => ({
  value: c, label: DocumentCategoryLabels[c],
}));

const CATEGORY_FILTER_OPTIONS: SearchableSelectOption[] = [
  { value: "ALL", label: "Semua Kategori" },
  ...CATEGORY_OPTIONS,
  // Kategori dokumentasi tahapan (StagePhoto) ikut tampil di daftar,
  // jadi harus bisa difilter juga
  ...Object.entries(StagePhotoCategoryLabels).map(([value, label]) => ({
    value, label: `Dokumentasi: ${label}`,
  })),
];

const EMPTY_FORM: Omit<CreateDocumentDto, "locationId" | "uploadedBy"> = {
  category: DocumentCategory.LAINNYA,
  name: "",
  fileName: "",
  fileUrl: "",
  fileSizeKb: undefined,
  notes: "",
};

// ── Upload Dialog ─────────────────────────────────────────────────────────────
function UploadDocumentDialog({
  open,
  locationId,
  locationName,
  onOpenChange,
}: {
  open: boolean;
  locationId: string;
  locationName: string;
  onOpenChange: (v: boolean) => void;
}) {
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const create = useCreateDocument(locationId);

  function reset() {
    setForm({ ...EMPTY_FORM });
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    if (!dataUrl) return;
    setForm((f) => ({
      ...f,
      fileName: file.name,
      fileUrl: dataUrl,
      fileSizeKb: Math.round(file.size / 1024),
      name: f.name || file.name.replace(/\.[^.]+$/, ""),
    }));
  }

  function handleSubmit() {
    if (!form.name || !form.fileUrl) return;
    create.mutate(
      { ...form, locationId },
      {
        onSuccess: () => {
          reset();
          onOpenChange(false);
        },
      }
    );
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-primary" />
            Upload Dokumen
          </DialogTitle>
          <p className="text-xs text-muted-foreground">{locationName}</p>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* File picker */}
          <div className="space-y-1.5">
            <Label>File Dokumen</Label>
            <label className="flex items-center gap-3 w-full cursor-pointer border-2 border-dashed rounded-lg p-4 hover:border-primary/50 transition-colors">
              <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
              <div className="min-w-0">
                {form.fileName ? (
                  <p className="text-sm font-medium truncate text-primary">{form.fileName}</p>
                ) : (
                  <p className="text-sm text-muted-foreground">Klik untuk pilih file atau drag &amp; drop</p>
                )}
                <p className="text-[11px] text-muted-foreground">PDF, DOCX, ZIP, JPG, PNG (maks. 10 MB)</p>
              </div>
              <input type="file" className="hidden" onChange={handleFile} />
            </label>
          </div>

          {/* Kategori */}
          <div className="space-y-1.5">
            <Label>Kategori</Label>
            <SearchableSelect
              options={CATEGORY_OPTIONS}
              value={form.category}
              onValueChange={(v) => v && setForm((f) => ({ ...f, category: v as DocumentCategory }))}
              searchPlaceholder="Cari kategori..."
            />
          </div>

          {/* Nama dokumen */}
          <div className="space-y-1.5">
            <Label>Nama Dokumen</Label>
            <Input
              placeholder="Contoh: BA Uji Fungsi Peralatan"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>

          {/* Catatan */}
          <div className="space-y-1.5">
            <Label>Catatan <span className="text-muted-foreground">(opsional)</span></Label>
            <Textarea
              placeholder="Catatan tambahan tentang dokumen ini..."
              value={form.notes ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={2}
              className="resize-none"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }}>
            Batal
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!form.name || !form.fileUrl || create.isPending}
            className="h-9 px-6 text-xs font-bold shadow-lg"
          >
            {create.isPending && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
            Simpan Dokumen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Document Row ──────────────────────────────────────────────────────────────
function DocumentRow({
  doc,
  onDelete,
  onView,
}: {
  doc: DocumentEntry;
  onDelete?: (doc: DocumentEntry) => void;
  onView: (doc: DocumentEntry) => void;
}) {
  const colorClass = categoryColor(doc);
  // Dokumentasi tahapan hanya bisa dihapus dari halaman detail lokasi.
  const canDelete = onDelete && doc.source !== "STAGE_PHOTO";

  return (
    <div className="flex items-center gap-3 py-3 px-4 hover:bg-muted/30 transition-colors group">
      <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
        <FileText className="h-4.5 w-4.5 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium leading-tight truncate">{doc.name}</p>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <Badge className={`text-[10px] px-1.5 py-0 border-0 ${colorClass}`}>
            {categoryLabel(doc)}
          </Badge>
          {doc.source === "STAGE_PHOTO" && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0">Tahapan</Badge>
          )}
          <span className="text-[11px] text-muted-foreground font-mono truncate">{doc.fileName}</span>
          {doc.fileSizeKb && (
            <span className="text-[11px] text-muted-foreground">
              {doc.fileSizeKb >= 1024
                ? `${(doc.fileSizeKb / 1024).toFixed(1)} MB`
                : `${doc.fileSizeKb} KB`}
            </span>
          )}
        </div>
        {doc.notes && <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{doc.notes}</p>}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <span className="text-[11px] text-muted-foreground hidden sm:block">
          {formatDateShort(doc.createdAt)}
        </span>
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
          onClick={() => onView(doc)}
          title="Lihat"
        >
          <Eye className="h-3.5 w-3.5" />
        </Button>
        <a href={doc.fileUrl} download={doc.fileName} title="Unduh">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
        </a>
        {canDelete && (
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-destructive opacity-0 group-hover:opacity-100 transition-opacity hover:bg-destructive/10"
            onClick={() => onDelete!(doc)}
            title="Hapus"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Per-Location Card ─────────────────────────────────────────────────────────
function LocationDocumentCard({
  location,
  search,
  categoryFilter,
}: {
  location: LocationOption;
  search: string;
  categoryFilter: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DocumentEntry | null>(null);
  const [viewTarget, setViewTarget] = useState<DocumentEntry | null>(null);

  const { data, isLoading } = useDocuments(expanded ? location.id : "");
  const deleteMutation = useDeleteDocument(location.id);
  const { canManageField: canWrite } = usePermissions();

  const docs = useMemo(() => {
    let list = data?.data ?? [];
    if (categoryFilter !== "ALL") list = list.filter((d) => d.category === categoryFilter);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.fileName.toLowerCase().includes(q) ||
          (d.notes ?? "").toLowerCase().includes(q)
      );
    }
    return list;
  }, [data, categoryFilter, search]);

  const totalCount = data?.data?.length ?? 0;

  return (
    <>
      <Card className="overflow-hidden">
        {/* Card header */}
        <button
          className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-muted/30 transition-colors text-left"
          onClick={() => setExpanded((v) => !v)}
        >
          <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <MapPin className="h-4 w-4 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold leading-tight truncate">{location.name}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {location.city}, {location.province}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {expanded && totalCount > 0 && (
              <Badge variant="secondary" className="text-[11px]">
                {totalCount} dokumen
              </Badge>
            )}
            {expanded ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            )}
          </div>
        </button>

        {/* Expanded content */}
        {expanded && (
          <div className="border-t">
            {/* Toolbar */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-muted/20">
              <span className="text-xs text-muted-foreground">
                {isLoading ? "Memuat..." : `${docs.length} dokumen`}
                {(search || categoryFilter !== "ALL") && totalCount > docs.length && ` dari ${totalCount}`}
              </span>
              {canWrite && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5"
                  onClick={(e) => { e.stopPropagation(); setUploadOpen(true); }}
                >
                  <Upload className="h-3 w-3" />
                  Upload Dokumen
                </Button>
              )}
            </div>

            {/* Document list */}
            {isLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : docs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <FolderOpen className="h-10 w-10 text-muted-foreground/40 mb-2" />
                <p className="text-sm text-muted-foreground">
                  {totalCount === 0 ? "Belum ada dokumen di lokasi ini" : "Tidak ada dokumen yang cocok"}
                </p>
                {totalCount === 0 && canWrite && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 h-7 text-xs gap-1.5"
                    onClick={() => setUploadOpen(true)}
                  >
                    <Upload className="h-3 w-3" />
                    Upload Dokumen Pertama
                  </Button>
                )}
              </div>
            ) : (
              <div className="divide-y">
                {docs.map((doc) => (
                  <DocumentRow key={doc.id} doc={doc} onDelete={canWrite ? setDeleteTarget : undefined} onView={setViewTarget} />
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      <UploadDocumentDialog
        open={uploadOpen}
        locationId={location.id}
        locationName={location.name}
        onOpenChange={setUploadOpen}
      />

      {/* Viewer file dokumen (data URL: gambar inline, PDF via iframe) */}
      <Dialog open={!!viewTarget} onOpenChange={(open: boolean) => !open && setViewTarget(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-base">{viewTarget?.name}</DialogTitle>
            <p className="text-xs text-muted-foreground font-mono">{viewTarget?.fileName}</p>
          </DialogHeader>
          {viewTarget && fileKind(viewTarget.fileUrl) === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={viewTarget.fileUrl} alt={viewTarget.name} className="max-h-[70vh] w-full object-contain rounded-md border" />
          ) : viewTarget && fileKind(viewTarget.fileUrl) === "pdf" ? (
            <iframe src={viewTarget.fileUrl} title={viewTarget.name} className="h-[70vh] w-full rounded-md border" />
          ) : viewTarget && fileKind(viewTarget.fileUrl) === "video" ? (
            <video src={viewTarget.fileUrl} controls className="max-h-[70vh] w-full rounded-md border bg-black" />
          ) : (
            <p className="text-sm text-muted-foreground text-center py-8">
              Pratinjau tidak tersedia untuk jenis file ini — gunakan tombol Unduh.
            </p>
          )}
          <DialogFooter>
            {viewTarget && (
              <a href={viewTarget.fileUrl} download={viewTarget.fileName}>
                <Button variant="outline"><Download className="h-4 w-4 mr-1" /> Unduh</Button>
              </a>
            )}
            <Button onClick={() => setViewTarget(null)}>Tutup</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(open: boolean) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Dokumen</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Dokumen <strong>{deleteTarget?.name}</strong> akan dihapus secara permanen. Tindakan ini tidak dapat dibatalkan.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Batal</Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!deleteTarget) return;
                deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) });
              }}
            >
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── Berita Acara Hub Panel ────────────────────────────────────────────────────
const BA_TYPE_OPTIONS: SearchableSelectOption[] = Object.values(BeritaAcaraType).map((t) => ({
  value: t,
  label: `${BeritaAcaraTypeCodes[t]} · ${BeritaAcaraTypeLabels[t]}`,
}));

const BA_TYPE_FILTER_OPTIONS: SearchableSelectOption[] = [
  { value: "ALL", label: "Semua Jenis BA" },
  ...BA_TYPE_OPTIONS,
];

const BA_STATUS_STYLES: Record<BeritaAcaraStatus, string> = {
  [BeritaAcaraStatus.DRAFT]: "bg-slate-100 text-slate-700 border-slate-200",
  [BeritaAcaraStatus.PENDING_APPROVAL]: "bg-amber-50 text-amber-800 border-amber-200",
  [BeritaAcaraStatus.FINAL]: "bg-emerald-50 text-emerald-700 border-emerald-200",
  [BeritaAcaraStatus.REJECTED]: "bg-red-50 text-red-700 border-red-200",
};

function BeritaAcaraHub({
  locations,
  initialStatus,
}: {
  locations: LocationOption[];
  initialStatus: string;
}) {
  const { canManageField, canApproveBA } = usePermissions();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState(initialStatus || "ALL");
  const [locationFilter, setLocationFilter] = useState("ALL");

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadForm, setUploadForm] = useState<{
    locationId: string;
    type: BeritaAcaraType;
    title: string;
    date: string;
    fileUrl: string;
    fileName: string;
  }>({
    locationId: "",
    type: BeritaAcaraType.BA_PENGANTARAN,
    title: "",
    date: todayDateInput(),
    fileUrl: "",
    fileName: "",
  });

  const [previewBA, setPreviewBA] = useState<BeritaAcara | null>(null);
  const [rejectTarget, setRejectTarget] = useState<BeritaAcara | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<BeritaAcara | null>(null);

  useEffect(() => {
    if (initialStatus) setStatusFilter(initialStatus);
  }, [initialStatus]);

  const { data: baRes, isLoading } = useBeritaAcaraList();
  const createBA = useCreateBeritaAcara();
  const approveBA = useApproveBeritaAcara();
  const rejectBA = useRejectBeritaAcara();
  const deleteBA = useDeleteBeritaAcara();

  const allBA: BeritaAcara[] = baRes?.data ?? [];

  const counts = useMemo(() => ({
    total: allBA.length,
    pending: allBA.filter((b) => b.status === BeritaAcaraStatus.PENDING_APPROVAL).length,
    approved: allBA.filter((b) => b.status === BeritaAcaraStatus.FINAL).length,
    rejected: allBA.filter((b) => b.status === BeritaAcaraStatus.REJECTED).length,
  }), [allBA]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allBA.filter((ba) => {
      if (typeFilter !== "ALL" && ba.type !== typeFilter) return false;
      if (statusFilter !== "ALL" && ba.status !== statusFilter) return false;
      if (locationFilter !== "ALL" && ba.locationId !== locationFilter) return false;
      if (q) {
        const hay = `${ba.documentNumber} ${ba.title} ${ba.location?.name ?? ""} ${ba.location?.city ?? ""} ${ba.fileName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allBA, search, typeFilter, statusFilter, locationFilter]);

  const locFilterOptions = useMemo<SearchableSelectOption[]>(
    () => [
      { value: "ALL", label: "Semua Titik Lokasi" },
      ...locations.map((l) => ({ value: l.id, label: `${l.code} · ${l.name}` })),
    ],
    [locations],
  );

  const locSelectOptions = useMemo<SearchableSelectOption[]>(
    () => locations.map((l) => ({ value: l.id, label: `${l.code} · ${l.name} (${l.city})` })),
    [locations],
  );

  async function handleBAFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Ukuran file maksimal 10 MB");
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    if (!dataUrl) return;
    setUploadForm((f) => ({
      ...f,
      fileUrl: dataUrl,
      fileName: file.name,
      title: f.title || file.name.replace(/\.[^/.]+$/, ""),
    }));
  }

  function handleCreateBA() {
    if (!uploadForm.locationId || !uploadForm.title.trim() || !uploadForm.fileUrl) return;
    createBA.mutate(
      {
        locationId: uploadForm.locationId,
        type: uploadForm.type,
        title: uploadForm.title.trim(),
        date: uploadForm.date,
        fileUrl: uploadForm.fileUrl,
        fileName: uploadForm.fileName,
      },
      {
        onSuccess: () => {
          toast.success("Berita Acara berhasil diunggah & menunggu persetujuan");
          setUploadOpen(false);
          setUploadForm({
            locationId: locations.length === 1 ? locations[0].id : "",
            type: BeritaAcaraType.BA_PENGANTARAN,
            title: "",
            date: todayDateInput(),
            fileUrl: "",
            fileName: "",
          });
        },
      },
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI ringkas yang bisa diklik sebagai filter status */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { key: "ALL", label: "Total Berita Acara", val: counts.total, color: "text-foreground" },
          { key: BeritaAcaraStatus.PENDING_APPROVAL, label: "Menunggu Persetujuan", val: counts.pending, color: "text-amber-600" },
          { key: BeritaAcaraStatus.FINAL, label: "Disetujui", val: counts.approved, color: "text-emerald-600" },
          { key: BeritaAcaraStatus.REJECTED, label: "Ditolak", val: counts.rejected, color: "text-red-600" },
        ].map((item) => (
          <Card
            key={item.key}
            className={`cursor-pointer transition-all hover:border-primary/40 ${
              statusFilter === item.key ? "ring-2 ring-primary/30 border-primary/50" : ""
            }`}
            onClick={() => setStatusFilter(item.key)}
          >
            <CardContent className="p-3.5">
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <p className={`text-2xl font-bold tabular-nums mt-0.5 ${item.color}`}>{item.val}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filter bar + tombol upload */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Cari nomor BA, judul, atau lokasi..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <SearchableSelect
          options={BA_TYPE_FILTER_OPTIONS}
          value={typeFilter}
          onValueChange={(v) => setTypeFilter(v || "ALL")}
          searchPlaceholder="Cari jenis BA..."
          className="lg:w-56"
        />
        <SearchableSelect
          options={locFilterOptions}
          value={locationFilter}
          onValueChange={(v) => setLocationFilter(v || "ALL")}
          searchPlaceholder="Cari lokasi..."
          className="lg:w-60"
        />
        {canManageField && (
          <Button
            size="sm"
            onClick={() => {
              setUploadForm((f) => ({
                ...f,
                locationId: f.locationId || (locations.length === 1 ? locations[0].id : ""),
              }));
              setUploadOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" /> Upload Berita Acara
          </Button>
        )}
      </div>

      {/* Daftar Berita Acara */}
      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <FileCheck2 className="h-10 w-10 text-muted-foreground/30 mx-auto" />
              <p className="text-sm text-muted-foreground">Belum ada Berita Acara yang sesuai filter.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/30 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-semibold">Berita Acara</th>
                  <th className="px-3 py-2.5 font-semibold">Jenis</th>
                  <th className="px-3 py-2.5 font-semibold">Titik Lokasi</th>
                  <th className="px-3 py-2.5 font-semibold">Tanggal</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((ba) => (
                  <tr key={ba.id} className="hover:bg-muted/15">
                    <td className="px-4 py-3 max-w-[260px]">
                      <p className="font-medium truncate">{ba.title}</p>
                      <p className="text-[11px] font-mono text-muted-foreground truncate">{ba.documentNumber}</p>
                      {ba.status === BeritaAcaraStatus.REJECTED && ba.rejectionNote && (
                        <p className="text-[11px] text-red-600 mt-0.5 line-clamp-2">
                          Alasan tolak: {ba.rejectionNote}
                        </p>
                      )}
                      {ba.status === BeritaAcaraStatus.FINAL && ba.approvedBy?.name && (
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          Disetujui oleh {ba.approvedBy.name}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge variant="outline" className="text-[10px]">
                        {BeritaAcaraTypeCodes[ba.type]} · {BeritaAcaraTypeLabels[ba.type]}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <Link
                        href={`/locations/detail?id=${ba.locationId}`}
                        className="text-xs font-medium hover:text-primary hover:underline inline-flex items-center gap-1"
                      >
                        {ba.location?.name ?? "—"}
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </Link>
                      {ba.location?.city && (
                        <p className="text-[11px] text-muted-foreground">{ba.location.city}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateShort(ba.date)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge variant="outline" className={`text-[10px] ${BA_STATUS_STYLES[ba.status]}`}>
                        {ba.status === BeritaAcaraStatus.PENDING_APPROVAL && <Clock className="h-3 w-3 mr-1" />}
                        {ba.status === BeritaAcaraStatus.FINAL && <CheckCircle2 className="h-3 w-3 mr-1" />}
                        {ba.status === BeritaAcaraStatus.REJECTED && <XCircle className="h-3 w-3 mr-1" />}
                        {BeritaAcaraStatusLabels[ba.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {ba.fileUrl && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            title="Pratinjau file"
                            onClick={() => setPreviewBA(ba)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canApproveBA && ba.status === BeritaAcaraStatus.PENDING_APPROVAL && ba.fileUrl && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                              disabled={approveBA.isPending}
                              onClick={() =>
                                approveBA.mutate(ba.id, {
                                  onSuccess: () => toast.success("Berita Acara disetujui"),
                                })
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Setujui
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs text-red-700 border-red-200 hover:bg-red-50"
                              onClick={() => {
                                setRejectNote("");
                                setRejectTarget(ba);
                              }}
                            >
                              <XCircle className="h-3.5 w-3.5 mr-1" /> Tolak
                            </Button>
                          </>
                        )}
                        {canManageField && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-red-600 hover:bg-red-50"
                            title="Hapus Berita Acara"
                            onClick={() => setDeleteTarget(ba)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Dialog Upload Berita Acara */}
      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Upload Berita Acara</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs">Titik Lokasi <span className="text-destructive">*</span></Label>
              <SearchableSelect
                options={locSelectOptions}
                value={uploadForm.locationId}
                onValueChange={(v) => setUploadForm((f) => ({ ...f, locationId: v }))}
                placeholder="Pilih titik lokasi..."
                searchPlaceholder="Cari lokasi..."
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Jenis Berita Acara <span className="text-destructive">*</span></Label>
              <SearchableSelect
                options={BA_TYPE_OPTIONS}
                value={uploadForm.type}
                onValueChange={(v) => setUploadForm((f) => ({ ...f, type: v as BeritaAcaraType }))}
                placeholder="Pilih jenis BA..."
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Tanggal <span className="text-destructive">*</span></Label>
                <Input
                  type="date"
                  value={uploadForm.date}
                  onChange={(e) => setUploadForm((f) => ({ ...f, date: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">File Scan/PDF <span className="text-destructive">*</span></Label>
                <label className="flex items-center justify-center gap-1.5 h-9 px-3 rounded-md border border-dashed text-xs cursor-pointer hover:bg-muted/30">
                  <Upload className="h-3.5 w-3.5" />
                  <span className="truncate">{uploadForm.fileName || "Pilih file..."}</span>
                  <input type="file" accept=".pdf,image/*" className="sr-only" onChange={handleBAFile} />
                </label>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Judul Dokumen <span className="text-destructive">*</span></Label>
              <Input
                placeholder="Contoh: BA Uji Fungsi Hari H-1"
                value={uploadForm.title}
                onChange={(e) => setUploadForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setUploadOpen(false)}>Batal</Button>
            <Button
              size="sm"
              disabled={!uploadForm.locationId || !uploadForm.title.trim() || !uploadForm.fileUrl || createBA.isPending}
              onClick={handleCreateBA}
            >
              {createBA.isPending && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Unggah
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Pratinjau File BA */}
      <Dialog open={!!previewBA} onOpenChange={(open) => !open && setPreviewBA(null)}>
        <DialogContent centered className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-base">{previewBA?.title}</DialogTitle>
            <p className="text-xs text-muted-foreground font-mono">
              {previewBA?.documentNumber} {previewBA?.fileName ? `· ${previewBA.fileName}` : ""}
            </p>
          </DialogHeader>
          {previewBA?.fileUrl && (
            fileKind(previewBA.fileUrl) === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewBA.fileUrl} alt={previewBA.title} className="max-h-[70vh] w-full object-contain rounded border" />
            ) : (
              <iframe src={previewBA.fileUrl} title={previewBA.title} className="h-[70vh] w-full rounded border" />
            )
          )}
          <DialogFooter>
            {previewBA?.fileUrl && (
              <a href={previewBA.fileUrl} download={previewBA.fileName ?? `${previewBA.documentNumber}.pdf`}>
                <Button variant="outline" size="sm"><Download className="h-4 w-4 mr-1.5" /> Unduh</Button>
              </a>
            )}
            <Button size="sm" onClick={() => setPreviewBA(null)}>Tutup</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Tolak BA */}
      <Dialog open={!!rejectTarget} onOpenChange={(open) => !open && setRejectTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Tolak Berita Acara</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <p className="text-xs text-muted-foreground">
              Tuliskan alasan penolakan untuk <strong>{rejectTarget?.title}</strong> agar tim lapangan dapat memperbaiki dan mengunggah ulang.
            </p>
            <Textarea
              rows={3}
              placeholder="Contoh: Tanda tangan pihak kedua belum lengkap / scan buram..."
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setRejectTarget(null)}>Batal</Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={!rejectNote.trim() || rejectBA.isPending}
              onClick={() => {
                if (!rejectTarget) return;
                rejectBA.mutate(
                  { id: rejectTarget.id, note: rejectNote.trim() },
                  {
                    onSuccess: () => {
                      toast.success("Berita Acara ditolak");
                      setRejectTarget(null);
                    },
                  },
                );
              }}
            >
              {rejectBA.isPending && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              Tolak Berita Acara
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Hapus BA */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Hapus Berita Acara</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Hapus Berita Acara <strong>{deleteTarget?.title}</strong> secara permanen?
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>Batal</Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleteBA.isPending}
              onClick={() => {
                if (!deleteTarget) return;
                deleteBA.mutate(deleteTarget.id, {
                  onSuccess: () => {
                    toast.success("Berita Acara dihapus");
                    setDeleteTarget(null);
                  },
                });
              }}
            >
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
function DocumentsPageContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "berita-acara" ? "berita-acara" : "dokumen";
  const initialStatus = searchParams.get("status") ?? "ALL";

  const [activeTab, setActiveTab] = useState<"dokumen" | "berita-acara">(initialTab);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "berita-acara" || t === "dokumen") setActiveTab(t);
  }, [searchParams]);

  const { data: locResponse, isLoading: locLoading } = useLocationOptions();
  const { data: baRes } = useBeritaAcaraList();
  const locations: LocationOption[] = locResponse?.data ?? [];
  const pendingBACount = useMemo(
    () => (baRes?.data ?? []).filter((b) => b.status === BeritaAcaraStatus.PENDING_APPROVAL).length,
    [baRes],
  );

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Pusat Dokumen &amp; Berita Acara</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Arsip dokumen formal, dokumentasi tahapan lapangan, serta persetujuan Berita Acara lintas titik lokasi
        </p>
      </div>

      {/* Tab switcher */}
      <div className="flex gap-2 border-b">
        <button
          type="button"
          onClick={() => setActiveTab("dokumen")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors inline-flex items-center gap-2 ${
            activeTab === "dokumen"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <FolderOpen className="h-4 w-4" />
          Dokumen &amp; Foto Lokasi
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("berita-acara")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors inline-flex items-center gap-2 ${
            activeTab === "berita-acara"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <FileCheck2 className="h-4 w-4" />
          Berita Acara
          {pendingBACount > 0 && (
            <Badge className="h-5 px-1.5 text-[10px] bg-amber-500 text-white hover:bg-amber-500">
              {pendingBACount}
            </Badge>
          )}
        </button>
      </div>

      {activeTab === "berita-acara" ? (
        <BeritaAcaraHub locations={locations} initialStatus={initialStatus} />
      ) : (
        <>
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Cari nama atau file dokumen..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <SearchableSelect
              options={CATEGORY_FILTER_OPTIONS}
              value={categoryFilter}
              onValueChange={(v) => setCategoryFilter(v || "ALL")}
              searchPlaceholder="Cari kategori..."
              className="sm:w-56"
            />
          </div>

          {/* Location cards */}
          {locLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : locations.length === 0 ? (
            <div className="text-center py-16">
              <FolderOpen className="h-12 w-12 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-muted-foreground">Belum ada titik lokasi terdaftar</p>
            </div>
          ) : (
            <div className="space-y-3">
              {locations.map((loc) => (
                <LocationDocumentCard
                  key={loc.id}
                  location={loc}
                  search={search}
                  categoryFilter={categoryFilter}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <DocumentsPageContent />
    </Suspense>
  );
}
