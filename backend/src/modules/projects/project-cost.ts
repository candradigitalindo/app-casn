import { CostCategory, PersonnelRole, Prisma, PriceUnit } from '@prisma/client';

export const COST_CATEGORY_LABELS: Record<CostCategory, string> = {
  SEWA_SARPRAS: 'Sewa sarpras',
  TENAGA_TEKNIS: 'Honor tenaga teknis',
  TRANSPORTASI: 'Transportasi & mobilisasi',
  AKOMODASI: 'Akomodasi',
  KONSUMSI: 'Konsumsi',
  KOMUNIKASI: 'Komunikasi & internet',
  PERLENGKAPAN: 'Perlengkapan & ATK',
  OVERHEAD: 'Overhead',
  LAINNYA: 'Lain-lain',
};
export const COST_CATEGORIES = Object.keys(
  COST_CATEGORY_LABELS,
) as CostCategory[];

// Peran tenaga teknis penyedia dan kolom jumlahnya di master per tier kapasitas.
export const PERSONNEL_FIELDS = [
  ['KOORDINATOR', 'koordinator', 'Koordinator'],
  ['TENAGA_IT', 'tenagaIt', 'Tenaga IT'],
  ['ELEKTRIKAL', 'elektrikal', 'Elektrikal'],
  ['TENAGA_SARPRAS', 'sarpras', 'Tenaga sarpras'],
] as const satisfies readonly (readonly [PersonnelRole, string, string])[];

export function perEventPrice(
  price: Prisma.Decimal.Value,
  unit: PriceUnit,
  days: number,
) {
  return new Prisma.Decimal(price)
    .mul(unit === 'PER_HARI' ? days : 1)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

type PricedLine = {
  qty: number;
  unitPrice: Prisma.Decimal.Value;
  priceUnit: PriceUnit;
};

// Anggaran RAB per kategori untuk satu lokasi rencana: barang dari alokasi vendor,
// sisanya dari baris biaya tenaga teknis dan operasional.
export function locationBudget(location: {
  days: number;
  requirements: { allocations: PricedLine[] }[];
  costLines: (PricedLine & { category: CostCategory })[];
}) {
  const budget = Object.fromEntries(
    COST_CATEGORIES.map((category) => [category, new Prisma.Decimal(0)]),
  ) as Record<CostCategory, Prisma.Decimal>;
  for (const requirement of location.requirements)
    for (const a of requirement.allocations)
      budget.SEWA_SARPRAS = budget.SEWA_SARPRAS.plus(
        allocationCost(a.qty, a.unitPrice, a.priceUnit, location.days),
      );
  for (const line of location.costLines)
    budget[line.category] = budget[line.category].plus(
      allocationCost(line.qty, line.unitPrice, line.priceUnit, location.days),
    );
  return budget;
}

export function allocationCost(
  qty: number,
  price: Prisma.Decimal.Value,
  unit: PriceUnit,
  days: number,
) {
  return new Prisma.Decimal(price)
    .mul(qty)
    .mul(unit === 'PER_HARI' ? days : 1)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}
export function sellingPrice(
  cost: Prisma.Decimal.Value,
  markup: Prisma.Decimal.Value,
) {
  return new Prisma.Decimal(cost)
    .mul(new Prisma.Decimal(markup).div(100).plus(1))
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}
export function capacityTier(capacity: number): 100 | 200 | 300 | 400 | 500 {
  return Math.min(500, Math.max(100, Math.ceil(capacity / 100) * 100)) as
    100 | 200 | 300 | 400 | 500;
}
