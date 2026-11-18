import { XlsxCell, XlsxSheet } from '../../common/utils/xlsx.util';
import type { ProjectsService } from './projects.service';

type Rab = Awaited<ReturnType<ProjectsService['rab']>>;
type Realization = Awaited<ReturnType<ProjectsService['realization']>>;

const money = (
  value: string | number | null | undefined,
  bold = false,
): XlsxCell => ({
  value: value === null || value === undefined ? null : Number(value),
  money: true,
  bold,
});
const bold = (value: string): XlsxCell => ({ value, bold: true });
const ratio = (part: string, whole: string, isBold = false): XlsxCell => ({
  value: Number(whole) ? Number(part) / Number(whole) : null,
  percent: true,
  bold: isBold,
});

export function rabSheets(rab: Rab, realization: Realization): XlsxSheet[] {
  const { project, summary } = rab;
  const title: XlsxCell[][] = [
    [bold(`RAB Internal — ${project.name}`)],
    [`${project.code} · ${project.agencyName} · Tahun anggaran ${project.fiscalYear}`],
    ['Harga satuan dinyatakan per event (harga harian × jumlah hari kegiatan).'],
    [],
  ];
  const section = (loc: Rab['locations'][number], key: string) =>
    loc.sections.find((item) => item.key === key)!.total;

  const overview: XlsxSheet = {
    name: 'Ringkasan',
    columns: [34, 11, 7, 18, 18, 18, 18, 18, 18, 10],
    rows: [
      ...title,
      [
        'Lokasi',
        'Kapasitas',
        'Hari',
        'Sewa sarpras',
        'Tenaga teknis',
        'Operasional',
        'Total RAB',
        'Penawaran',
        'Estimasi laba',
        'Margin',
      ].map(bold),
      ...rab.locations.map((loc) => [
        loc.name,
        loc.capacity,
        loc.days,
        money(section(loc, 'SARPRAS')),
        money(section(loc, 'TENAGA_TEKNIS')),
        money(section(loc, 'OPERASIONAL')),
        money(loc.rabTotal),
        money(loc.sellTotal),
        money(loc.netProfit),
        ratio(loc.netProfit, loc.sellTotal),
      ]),
      [
        bold('Total'),
        null,
        null,
        money(summary.sarprasTotal, true),
        money(summary.personnelTotal, true),
        money(summary.operationalTotal, true),
        money(summary.rabTotal, true),
        money(summary.sellTotal, true),
        money(summary.netProfit, true),
        ratio(summary.netProfit, summary.sellTotal, true),
      ],
      [],
      ['HPS', null, null, project.hpsAmount === null ? 'Belum diisi' : money(String(project.hpsAmount))],
      ...(summary.missingLines
        ? [[`Masih ada ${summary.missingLines} barang yang belum teralokasi penuh.`]]
        : []),
    ],
  };

  const detail: XlsxCell[][] = [...title];
  for (const loc of rab.locations) {
    detail.push([
      bold(`${loc.name} — ${loc.city}, ${loc.province} · ${loc.capacity} peserta · ${loc.days} hari`),
    ]);
    detail.push(
      ['No', 'Uraian', 'Keterangan', 'Volume', 'Satuan', 'Dasar harga', 'Harga satuan/event', 'Jumlah'].map(bold),
    );
    loc.sections.forEach((item, index) => {
      const letter = String.fromCharCode(65 + index);
      detail.push([bold(letter), bold(item.title)]);
      item.lines.forEach((line, n) =>
        detail.push([
          n + 1,
          line.description,
          line.detail,
          line.qty,
          line.unit,
          line.basis,
          money(line.perEventPrice),
          money(line.subtotal),
        ]),
      );
      detail.push([null, null, null, null, null, null, bold(`Subtotal ${letter}`), money(item.total, true)]);
    });
    detail.push([null, null, null, null, null, null, bold('Total RAB lokasi'), money(loc.rabTotal, true)]);
    detail.push([null, null, null, null, null, null, 'Nilai penawaran', money(loc.sellTotal)]);
    detail.push([null, null, null, null, null, null, 'Estimasi laba', money(loc.netProfit)]);
    detail.push([]);
  }

  const sheets: XlsxSheet[] = [
    overview,
    { name: 'RAB per lokasi', columns: [5, 34, 30, 9, 9, 28, 18, 18], rows: detail },
  ];
  const active = realization.locations.filter((loc) => loc.locationId);
  if (active.length) {
    const rows: XlsxCell[][] = [
      ...title,
      ['Lokasi', 'Kategori', 'Anggaran RAB', 'Realisasi', 'Sisa anggaran', 'Serapan'].map(bold),
    ];
    let budget = 0,
      actual = 0;
    for (const loc of active) {
      for (const item of loc.categories)
        rows.push([
          loc.name,
          item.label,
          money(item.budget),
          money(item.actual),
          money(item.variance),
          ratio(item.actual, item.budget),
        ]);
      rows.push([
        bold(`Total ${loc.name}`),
        null,
        money(loc.budgetTotal, true),
        money(loc.actualTotal, true),
        money(loc.variance, true),
        ratio(loc.actualTotal, loc.budgetTotal, true),
      ]);
      rows.push([]);
      budget += Number(loc.budgetTotal);
      actual += Number(loc.actualTotal);
    }
    rows.push([
      bold('Total lokasi operasional'),
      null,
      money(budget, true),
      money(actual, true),
      money(budget - actual, true),
      ratio(String(actual), String(budget), true),
    ]);
    sheets.push({ name: 'Realisasi', columns: [34, 28, 18, 18, 18, 10], rows });
  }
  return sheets;
}
