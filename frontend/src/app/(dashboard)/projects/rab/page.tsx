'use client';
import { Fragment, Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { handleQueryError, ApiError } from '@/lib/api-client';
import { money, projectApi, projectLabels } from '@/lib/api/projects';
import { usePermissions } from '@/lib/hooks/usePermissions';
import { useAuthStore } from '@/lib/stores/auth';
import { FeaturePage, QueryStatus } from '@/components/feature-page';
import { Button } from '@/components/ui/button';

const percent = (part: string, whole: string) =>
  Number(whole)
    ? `${((Number(part) / Number(whole)) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`
    : '-';
const negative = (value: string) => (Number(value) < 0 ? 'text-red-700' : '');

function RabPage() {
  const id = useSearchParams().get('id') ?? '';
  const { canManageProcurement } = usePermissions();
  const scoped = useAuthStore((s) => s.user?.locationId);
  const allowed = canManageProcurement && !scoped;
  const rab = useQuery({
    queryKey: ['projects', id, 'rab'],
    queryFn: () => projectApi.rab(id),
    enabled: !!id && allowed,
  });
  const realization = useQuery({
    queryKey: ['projects', id, 'realization'],
    queryFn: () => projectApi.realization(id),
    enabled: !!id && allowed,
  });
  const [downloading, setDownloading] = useState(false);
  if (!allowed)
    return (
      <FeaturePage title="RAB internal">
        Anda tidak memiliki akses pengadaan proyek.
      </FeaturePage>
    );
  const data = rab.data?.data;
  const actual = realization.data?.data;
  const download = async () => {
    if (!data) return;
    setDownloading(true);
    try {
      await projectApi.exportRab(id, data.project.code);
    } catch (error) {
      handleQueryError(error as ApiError);
    } finally {
      setDownloading(false);
    }
  };
  return (
    <FeaturePage
      title={data ? `RAB internal · ${data.project.name}` : 'RAB internal'}
      description={
        data
          ? `${data.project.code} · ${data.project.agencyName} · ${projectLabels[data.project.status]}`
          : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link className="text-sm text-primary" href={`/projects/detail?id=${id}`}>
          ← Detail proyek
        </Link>
        <Button variant="outline" disabled={!data || downloading} onClick={download}>
          Unduh Excel
        </Button>
        <Button disabled={!data} onClick={() => window.print()}>
          Cetak / simpan PDF
        </Button>
      </div>
      <QueryStatus
        loading={rab.isLoading}
        error={rab.isError}
        retry={() => rab.refetch()}
      />
      {data && (
        <>
          <p className="text-sm text-muted-foreground">
            Harga satuan dinyatakan per event: harga harian dikali jumlah hari
            kegiatan di lokasi. Biaya tenaga teknis dan operasional hanya untuk
            perhitungan internal dan tidak menambah nilai penawaran.
          </p>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <div className="border bg-white rounded-xl p-4">
              <p className="text-xs text-muted-foreground">Total RAB</p>
              <p className="font-semibold mt-2">{money(data.summary.rabTotal)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Sarpras {money(data.summary.sarprasTotal)} · Tenaga teknis{' '}
                {money(data.summary.personnelTotal)} · Operasional{' '}
                {money(data.summary.operationalTotal)}
              </p>
            </div>
            <div className="border bg-white rounded-xl p-4">
              <p className="text-xs text-muted-foreground">Nilai penawaran</p>
              <p className="font-semibold mt-2">{money(data.summary.sellTotal)}</p>
            </div>
            <div className="border bg-white rounded-xl p-4">
              <p className="text-xs text-muted-foreground">Estimasi laba</p>
              <p className={`font-semibold mt-2 ${negative(data.summary.netProfit)}`}>
                {money(data.summary.netProfit)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Margin{' '}
                {data.summary.marginPct === null
                  ? '-'
                  : `${Number(data.summary.marginPct).toLocaleString('id-ID')}%`}
              </p>
            </div>
            <div className="border bg-white rounded-xl p-4">
              <p className="text-xs text-muted-foreground">HPS</p>
              <p className="font-semibold mt-2">
                {data.project.hpsAmount === null || data.project.hpsAmount === undefined
                  ? 'Belum diisi'
                  : money(data.project.hpsAmount)}
              </p>
            </div>
          </div>
          {!!data.summary.missingLines && (
            <p className="text-amber-700">
              {data.summary.missingLines} barang belum teralokasi penuh; RAB
              sarpras belum final.
            </p>
          )}
          {data.locations.map((loc) => (
            <section
              key={loc.id}
              className="border bg-white rounded-xl overflow-hidden break-inside-avoid"
            >
              <div className="p-4 border-b">
                <h2 className="font-semibold">{loc.name}</h2>
                <p className="text-xs text-muted-foreground">
                  {loc.city}, {loc.province} · {loc.capacity} peserta · {loc.days} hari
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left">
                    <tr>
                      {['No', 'Uraian', 'Keterangan', 'Volume', 'Dasar harga', 'Harga satuan/event', 'Jumlah'].map(
                        (label, index) => (
                          <th
                            key={label}
                            className={`p-2 whitespace-nowrap ${index > 4 ? 'text-right' : ''}`}
                          >
                            {label}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {loc.sections.map((section, index) => {
                      const letter = String.fromCharCode(65 + index);
                      return (
                        <Fragment key={section.key}>
                          <tr className="border-t bg-muted/20 font-semibold">
                            <td className="p-2">{letter}</td>
                            <td className="p-2" colSpan={6}>
                              {section.title}
                            </td>
                          </tr>
                          {section.lines.length === 0 && (
                            <tr className="border-t">
                              <td />
                              <td className="p-2 text-muted-foreground" colSpan={6}>
                                Belum ada biaya.
                              </td>
                            </tr>
                          )}
                          {section.lines.map((line, n) => (
                            <tr
                              key={n}
                              className={`border-t ${line.missing ? 'text-amber-700' : ''}`}
                            >
                              <td className="p-2">{n + 1}</td>
                              <td className="p-2 min-w-40">{line.description}</td>
                              <td className="p-2 min-w-32">{line.detail}</td>
                              <td className="p-2 whitespace-nowrap">
                                {line.qty} {line.unit}
                              </td>
                              <td className="p-2 whitespace-nowrap">{line.basis}</td>
                              <td className="p-2 text-right whitespace-nowrap">
                                {money(line.perEventPrice)}
                              </td>
                              <td className="p-2 text-right whitespace-nowrap">
                                {money(line.subtotal)}
                              </td>
                            </tr>
                          ))}
                          <tr className="border-t">
                            <td className="p-2 text-right font-medium" colSpan={6}>
                              Subtotal {letter}
                            </td>
                            <td className="p-2 text-right font-medium whitespace-nowrap">
                              {money(section.total)}
                            </td>
                          </tr>
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t">
                      <th className="p-2 text-right" colSpan={6}>
                        Total RAB lokasi
                      </th>
                      <th className="p-2 text-right whitespace-nowrap">{money(loc.rabTotal)}</th>
                    </tr>
                    <tr>
                      <td className="p-2 text-right" colSpan={6}>
                        Nilai penawaran
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">{money(loc.sellTotal)}</td>
                    </tr>
                    <tr>
                      <td className="p-2 text-right" colSpan={6}>
                        Estimasi laba
                      </td>
                      <td className={`p-2 text-right whitespace-nowrap ${negative(loc.netProfit)}`}>
                        {money(loc.netProfit)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          ))}
          {actual?.activated ? (
            <section className="border bg-white rounded-xl p-4 space-y-4 break-inside-avoid">
              <div>
                <h2 className="font-semibold">Realisasi terhadap RAB</h2>
                <p className="text-xs text-muted-foreground">
                  Dihitung dari pengeluaran operasional yang dicatat di setiap
                  titik lokasi.
                </p>
              </div>
              {actual.locations
                .filter((loc) => loc.locationId)
                .map((loc) => (
                  <div key={loc.projectLocationId} className="space-y-2">
                    <div className="flex flex-wrap justify-between gap-2">
                      <h3 className="font-medium">{loc.name}</h3>
                      <Link
                        className="text-sm text-primary print:hidden"
                        href={`/expenses?locationId=${loc.locationId}`}
                      >
                        Catat / lihat pengeluaran →
                      </Link>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/50 text-left">
                          <tr>
                            {['Kategori', 'Anggaran RAB', 'Realisasi', 'Sisa anggaran', 'Serapan'].map(
                              (label) => (
                                <th key={label} className="p-2 whitespace-nowrap">
                                  {label}
                                </th>
                              ),
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {loc.categories.map((row) => (
                            <tr key={row.category} className="border-t">
                              <td className="p-2">{row.label}</td>
                              <td className="p-2 whitespace-nowrap">{money(row.budget)}</td>
                              <td className="p-2 whitespace-nowrap">{money(row.actual)}</td>
                              <td className={`p-2 whitespace-nowrap ${negative(row.variance)}`}>
                                {money(row.variance)}
                              </td>
                              <td className="p-2">{percent(row.actual, row.budget)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t font-semibold">
                            <td className="p-2">Total</td>
                            <td className="p-2 whitespace-nowrap">{money(loc.budgetTotal)}</td>
                            <td className="p-2 whitespace-nowrap">{money(loc.actualTotal)}</td>
                            <td className={`p-2 whitespace-nowrap ${negative(loc.variance)}`}>
                              {money(loc.variance)}
                            </td>
                            <td className="p-2">{percent(loc.actualTotal, loc.budgetTotal)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ))}
            </section>
          ) : (
            actual && (
              <p className="text-sm text-muted-foreground print:hidden">
                Realisasi tampil setelah proyek menang dan lokasi operasional
                diaktifkan.
              </p>
            )
          )}
        </>
      )}
    </FeaturePage>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="p-8">Memuat RAB…</p>}>
      <RabPage />
    </Suspense>
  );
}
