'use client';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { handleQueryError, ApiError } from '@/lib/api-client';
import { expensesApi, Expense, ExpenseFilters } from '@/lib/api/expenses';
import { money } from '@/lib/api/projects';
import { vendorsApi } from '@/lib/api/vendors';
import { useLocationOptions } from '@/lib/hooks/useLocations';
import { usePermissions } from '@/lib/hooks/usePermissions';
import { useAuthStore } from '@/lib/stores/auth';
import { formatDateShort, todayDateInput } from '@/lib/format';
import { CostCategory, CostCategoryLabels } from '@/types/enums';
import { FeaturePage, QueryStatus } from '@/components/feature-page';
import {
  ListPagination,
  useDebouncedSearch,
  useListPage,
} from '@/components/list-pagination';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@/components/ui/searchable-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const ALL = 'ALL';
const CATEGORIES = Object.values(CostCategory);
const share = (part: number, whole: number) =>
  whole
    ? `${((part / whole) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`
    : '-';

function ExpenseEditor({
  expense,
  defaultLocation,
  fixedLocation,
  locationOptions,
  vendorOptions,
  close,
}: {
  expense?: Expense;
  defaultLocation?: string;
  fixedLocation: boolean;
  locationOptions: SearchableSelectOption[];
  vendorOptions: SearchableSelectOption[] | null;
  close: () => void;
}) {
  const client = useQueryClient();
  const [form, setForm] = useState({
    locationId: expense?.locationId ?? defaultLocation ?? '',
    category: expense?.category ?? CostCategory.TRANSPORTASI,
    description: expense?.description ?? '',
    amount: expense ? String(expense.amount) : '',
    expenseDate: expense?.expenseDate.slice(0, 10) ?? todayDateInput(),
    vendorId: expense?.vendorId ?? '',
    receiptUrl: expense?.receiptUrl ?? '',
    notes: expense?.notes ?? '',
  });
  const [uploading, setUploading] = useState(false);
  const change = (patch: Partial<typeof form>) =>
    setForm((prev) => ({ ...prev, ...patch }));
  const save = useMutation({
    mutationFn: () => {
      const data = {
        locationId: form.locationId,
        category: form.category,
        description: form.description,
        amount: Number(form.amount),
        expenseDate: form.expenseDate,
        vendorId: form.vendorId || null,
        receiptUrl: form.receiptUrl || null,
        notes: form.notes || null,
      };
      return expense
        ? expensesApi.update(expense.id, data)
        : expensesApi.create(data);
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['expenses'] });
      client.invalidateQueries({ queryKey: ['projects'] });
      toast.success('Pengeluaran tersimpan');
      close();
    },
    onError: handleQueryError,
  });
  const upload = async (file?: File) => {
    if (!file) return;
    if (!form.locationId) {
      toast.error('Pilih lokasi terlebih dahulu');
      return;
    }
    setUploading(true);
    try {
      const response = await expensesApi.uploadReceipt(file, form.locationId);
      change({ receiptUrl: response.data.url });
      toast.success('Bukti terunggah');
    } catch (error) {
      handleQueryError(error as ApiError);
    } finally {
      setUploading(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{expense ? 'Ubah' : 'Catat'} pengeluaran</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          {!fixedLocation && (
            <label className="block text-sm">
              Titik lokasi
              <SearchableSelect
                className="w-full"
                options={locationOptions}
                value={form.locationId || null}
                onValueChange={(value) => change({ locationId: value })}
                placeholder="Pilih lokasi"
              />
            </label>
          )}
          <label className="block text-sm">
            Kategori
            <select
              className="border rounded-md w-full h-9"
              value={form.category}
              onChange={(e) => change({ category: e.target.value as CostCategory })}
            >
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {CostCategoryLabels[category]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Uraian
            <Input
              value={form.description}
              minLength={2}
              maxLength={200}
              required
              onChange={(e) => change({ description: e.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              Jumlah (Rp)
              <Input
                type="number"
                min={0.01}
                step="0.01"
                value={form.amount}
                required
                onChange={(e) => change({ amount: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Tanggal
              <Input
                type="date"
                value={form.expenseDate}
                required
                onChange={(e) => change({ expenseDate: e.target.value })}
              />
            </label>
          </div>
          {vendorOptions && (
            <label className="block text-sm">
              Pemasok (opsional)
              <SearchableSelect
                className="w-full"
                options={[{ value: '', label: 'Tanpa pemasok' }, ...vendorOptions]}
                value={form.vendorId}
                onValueChange={(value) => change({ vendorId: value })}
                placeholder="Tanpa pemasok"
              />
            </label>
          )}
          <div className="text-sm space-y-1">
            <span>Bukti / nota (gambar atau PDF)</span>
            <Input
              type="file"
              accept="image/*,application/pdf"
              disabled={uploading}
              onChange={(e) => upload(e.target.files?.[0])}
            />
            {form.receiptUrl && (
              <p className="text-xs">
                <a
                  className="text-primary"
                  href={form.receiptUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Lihat bukti
                </a>{' '}
                ·{' '}
                <button
                  type="button"
                  className="text-red-700"
                  onClick={() => change({ receiptUrl: '' })}
                >
                  Lepas bukti
                </button>
              </p>
            )}
          </div>
          <label className="block text-sm">
            Catatan
            <Input
              value={form.notes}
              maxLength={500}
              onChange={(e) => change({ notes: e.target.value })}
            />
          </label>
          <Button
            type="submit"
            disabled={save.isPending || uploading || !form.locationId}
          >
            Simpan pengeluaran
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExpensesPage() {
  const params = useSearchParams();
  const client = useQueryClient();
  const { canManageExpenses, canManageProcurement } = usePermissions();
  const scoped = useAuthStore((s) => s.user?.locationId);
  const [location, setLocation] = useState(
    scoped ?? params.get('locationId') ?? ALL,
  );
  const [category, setCategory] = useState(ALL);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedSearch(searchInput);
  const filters: ExpenseFilters = {
    locationId: location === ALL ? undefined : location,
    category: category === ALL ? undefined : category,
    from: from || undefined,
    to: to || undefined,
    search: search || undefined,
  };
  const [page, setPage] = useListPage(JSON.stringify(filters));
  const list = useQuery({
    queryKey: ['expenses', 'list', filters, page],
    queryFn: () => expensesApi.list(filters, page),
    enabled: canManageExpenses,
  });
  const summary = useQuery({
    queryKey: ['expenses', 'summary', filters.locationId],
    queryFn: () => expensesApi.summary(filters.locationId!),
    enabled: canManageExpenses && !!filters.locationId,
  });
  const locations = useLocationOptions(canManageExpenses);
  const vendors = useQuery({
    queryKey: ['vendors', 'expense-options'],
    queryFn: () => vendorsApi.getVendors(),
    enabled: canManageProcurement,
  });
  const locationOptions = useMemo(
    () =>
      (locations.data?.data ?? []).map((l) => ({
        value: l.id,
        label: l.name,
        keywords: l.code,
      })),
    [locations.data],
  );
  const vendorOptions = useMemo(
    () =>
      canManageProcurement
        ? (vendors.data?.data ?? []).map((v) => ({
            value: v.id,
            label: v.name,
            keywords: v.code,
          }))
        : null,
    [canManageProcurement, vendors.data],
  );
  const [editor, setEditor] = useState<{ expense?: Expense } | null>(null);
  const [exporting, setExporting] = useState(false);
  const remove = useMutation({
    mutationFn: (id: string) => expensesApi.remove(id),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['expenses'] });
      client.invalidateQueries({ queryKey: ['projects'] });
      toast.success('Pengeluaran dihapus');
    },
    onError: handleQueryError,
  });
  if (!canManageExpenses)
    return (
      <FeaturePage title="Pengeluaran operasional">
        Anda tidak memiliki akses pengeluaran operasional.
      </FeaturePage>
    );
  const rows = list.data?.data ?? [];
  const totals = list.data?.summary;
  const detail = summary.data?.data;
  const budget = detail?.budget;
  const download = async () => {
    setExporting(true);
    try {
      await expensesApi.export(filters);
    } catch (error) {
      handleQueryError(error as ApiError);
    } finally {
      setExporting(false);
    }
  };
  return (
    <FeaturePage
      title="Pengeluaran operasional"
      description="Realisasi biaya per titik lokasi, dibandingkan dengan RAB proyek asal lokasi."
    >
      <div className="flex flex-wrap items-end gap-3">
        {!scoped && (
          <label className="text-sm min-w-60">
            Titik lokasi
            <SearchableSelect
              className="w-full"
              options={[{ value: ALL, label: 'Semua lokasi' }, ...locationOptions]}
              value={location}
              onValueChange={setLocation}
              placeholder="Semua lokasi"
            />
          </label>
        )}
        <label className="text-sm">
          Kategori
          <select
            className="border rounded-md w-full h-9"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value={ALL}>Semua kategori</option>
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {CostCategoryLabels[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Dari
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          Sampai
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="text-sm">
          Cari
          <Input
            value={searchInput}
            placeholder="Uraian atau catatan"
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </label>
        <Button onClick={() => setEditor({})}>Catat pengeluaran</Button>
        <Button variant="outline" disabled={exporting} onClick={download}>
          Unduh Excel
        </Button>
      </div>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <div className="border bg-white rounded-xl p-4">
          <p className="text-xs text-muted-foreground">Realisasi sesuai filter</p>
          <p className="font-semibold mt-2">{money(totals?.amount ?? 0)}</p>
        </div>
        {budget && detail && (
          <>
            <div className="border bg-white rounded-xl p-4">
              <p className="text-xs text-muted-foreground">Anggaran RAB lokasi</p>
              <p className="font-semibold mt-2">{money(budget.total)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {budget.projectCode} · {budget.projectName}
              </p>
            </div>
            <div className="border bg-white rounded-xl p-4">
              <p className="text-xs text-muted-foreground">Total realisasi lokasi</p>
              <p className="font-semibold mt-2">{money(detail.actualTotal)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Serapan {share(detail.actualTotal, budget.total)}
              </p>
            </div>
            <div className="border bg-white rounded-xl p-4">
              <p className="text-xs text-muted-foreground">Sisa anggaran</p>
              <p
                className={`font-semibold mt-2 ${budget.total - detail.actualTotal < 0 ? 'text-red-700' : ''}`}
              >
                {money(budget.total - detail.actualTotal)}
              </p>
            </div>
          </>
        )}
      </div>
      {detail ? (
        <section className="border bg-white rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="p-3">Kategori · {detail.location.name}</th>
                {budget && <th className="p-3">Anggaran RAB</th>}
                <th className="p-3">Realisasi</th>
                {budget && <th className="p-3">Sisa</th>}
                {budget && <th className="p-3">Serapan</th>}
              </tr>
            </thead>
            <tbody>
              {CATEGORIES.filter(
                (item) => detail.actual[item] || budget?.byCategory[item],
              ).map((item) => {
                const planned = budget?.byCategory[item] ?? 0;
                const spent = detail.actual[item];
                return (
                  <tr key={item} className="border-t">
                    <td className="p-3">{CostCategoryLabels[item]}</td>
                    {budget && <td className="p-3">{money(planned)}</td>}
                    <td className="p-3">{money(spent)}</td>
                    {budget && (
                      <td className={`p-3 ${planned - spent < 0 ? 'text-red-700' : ''}`}>
                        {money(planned - spent)}
                      </td>
                    )}
                    {budget && <td className="p-3">{share(spent, planned)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!budget && (
            <p className="p-3 text-xs text-muted-foreground">
              {canManageProcurement
                ? 'Lokasi ini tidak berasal dari proyek pengadaan, jadi belum memiliki anggaran RAB.'
                : 'Anggaran RAB hanya ditampilkan untuk tim pengadaan.'}
            </p>
          )}
        </section>
      ) : (
        !!totals && Object.keys(totals.byCategory).length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs">
            {CATEGORIES.filter((item) => totals.byCategory[item]).map((item) => (
              <span key={item} className="border rounded-full bg-white px-3 py-1">
                {CostCategoryLabels[item]} · {money(totals.byCategory[item] ?? 0)}
              </span>
            ))}
          </div>
        )
      )}
      <QueryStatus
        loading={list.isLoading}
        error={list.isError}
        retry={() => list.refetch()}
      />
      <section className="border bg-white rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              {['Tanggal', 'Lokasi', 'Kategori', 'Uraian', 'Pemasok', 'Jumlah', 'Bukti', ''].map(
                (label, index) => (
                  <th key={index} className="p-3 whitespace-nowrap">
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="p-3 whitespace-nowrap">{formatDateShort(row.expenseDate)}</td>
                <td className="p-3 min-w-28">{row.location.name}</td>
                <td className="p-3 min-w-28">{CostCategoryLabels[row.category]}</td>
                <td className="p-3 min-w-40">
                  {row.description}
                  {row.notes && (
                    <span className="block text-xs text-muted-foreground">{row.notes}</span>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    Dicatat {row.createdBy.name}
                  </span>
                </td>
                <td className="p-3">{row.vendor?.name ?? '-'}</td>
                <td className="p-3 whitespace-nowrap">{money(row.amount)}</td>
                <td className="p-3">
                  {row.receiptUrl ? (
                    <a className="text-primary" href={row.receiptUrl} target="_blank" rel="noreferrer">
                      Lihat
                    </a>
                  ) : (
                    '-'
                  )}
                </td>
                <td className="p-3">
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditor({ expense: row })}>
                      Ubah
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (confirm(`Hapus pengeluaran ${row.description}?`)) remove.mutate(row.id);
                      }}
                    >
                      Hapus
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {!list.isLoading && rows.length === 0 && (
              <tr>
                <td className="p-6 text-center text-muted-foreground" colSpan={8}>
                  Belum ada pengeluaran sesuai filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <ListPagination
        page={page}
        total={list.data?.meta?.total}
        totalPages={list.data?.meta?.totalPages}
        onPage={setPage}
        loading={list.isFetching}
      />
      {editor && (
        <ExpenseEditor
          expense={editor.expense}
          defaultLocation={scoped ?? filters.locationId}
          fixedLocation={!!scoped}
          locationOptions={locationOptions}
          vendorOptions={vendorOptions}
          close={() => setEditor(null)}
        />
      )}
    </FeaturePage>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="p-8">Memuat pengeluaran…</p>}>
      <ExpensesPage />
    </Suspense>
  );
}
