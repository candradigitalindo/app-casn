import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CostCategory, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { paginate } from '../../common/dto/api-response.dto';
import { XlsxCell, XlsxSheet } from '../../common/utils/xlsx.util';
import {
  COST_CATEGORIES,
  COST_CATEGORY_LABELS,
  locationBudget,
} from '../projects/project-cost';
import {
  CreateExpenseDto,
  QueryExpenseDto,
  UpdateExpenseDto,
} from './expenses.dto';

const INCLUDE = {
  location: { select: { id: true, code: true, name: true } },
  vendor: { select: { id: true, code: true, name: true } },
  createdBy: { select: { id: true, name: true } },
} as const;
const EXPORT_LIMIT = 20000;
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

@Injectable()
export class ExpensesService {
  constructor(private prisma: PrismaService) {}

  private where(query: QueryExpenseDto): Prisma.LocationExpenseWhereInput {
    return {
      ...(query.locationId ? { locationId: query.locationId } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.from || query.to
        ? {
            expenseDate: {
              ...(query.from ? { gte: day(query.from) } : {}),
              ...(query.to ? { lte: day(query.to) } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { description: { contains: query.search, mode: 'insensitive' } },
              { notes: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
  }

  private async byCategory(where: Prisma.LocationExpenseWhereInput) {
    const rows = await this.prisma.locationExpense.groupBy({
      by: ['category'],
      where,
      _sum: { amount: true },
    });
    const amounts = Object.fromEntries(
      rows.map((row) => [row.category, row._sum.amount ?? new Prisma.Decimal(0)]),
    ) as Partial<Record<CostCategory, Prisma.Decimal>>;
    const total = rows.reduce(
      (sum, row) => sum.plus(row._sum.amount ?? 0),
      new Prisma.Decimal(0),
    );
    return { amounts, total };
  }

  async list(query: QueryExpenseDto) {
    const { page = 1, limit = 20 } = query;
    const where = this.where(query);
    const [data, total, spent] = await Promise.all([
      this.prisma.locationExpense.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.locationExpense.count({ where }),
      this.byCategory(where),
    ]);
    return {
      ...paginate(data, total, page, limit),
      summary: {
        amount: spent.total.toNumber(),
        byCategory: Object.fromEntries(
          Object.entries(spent.amounts).map(([key, value]) => [key, value.toNumber()]),
        ),
      },
    };
  }

  // Anggaran berasal dari RAB lokasi rencana yang diaktivasi menjadi lokasi ini.
  private async budget(locationId: string) {
    const planned = await this.prisma.projectLocation.findUnique({
      where: { locationId },
      include: {
        project: { select: { id: true, code: true, name: true } },
        requirements: { include: { allocations: true } },
        costLines: true,
      },
    });
    if (!planned) return null;
    const budget = locationBudget(planned);
    return {
      projectId: planned.project.id,
      projectCode: planned.project.code,
      projectName: planned.project.name,
      byCategory: Object.fromEntries(
        COST_CATEGORIES.map((category) => [category, budget[category].toNumber()]),
      ) as Record<CostCategory, number>,
      total: COST_CATEGORIES.reduce(
        (sum, category) => sum.plus(budget[category]),
        new Prisma.Decimal(0),
      ).toNumber(),
    };
  }

  async summary(locationId: string, withBudget: boolean) {
    const location = await this.prisma.location.findUnique({
      where: { id: locationId },
      select: { id: true, code: true, name: true },
    });
    if (!location) throw new NotFoundException('Lokasi tidak ditemukan');
    const spent = await this.byCategory({ locationId });
    return {
      location,
      actual: Object.fromEntries(
        COST_CATEGORIES.map((category) => [
          category,
          spent.amounts[category]?.toNumber() ?? 0,
        ]),
      ) as Record<CostCategory, number>,
      actualTotal: spent.total.toNumber(),
      budget: withBudget ? await this.budget(locationId) : null,
    };
  }

  private async assertReferences(locationId?: string, vendorId?: string | null) {
    if (
      locationId &&
      !(await this.prisma.location.count({ where: { id: locationId } }))
    )
      throw new NotFoundException('Lokasi tidak ditemukan');
    if (vendorId && !(await this.prisma.vendor.count({ where: { id: vendorId } })))
      throw new BadRequestException('Vendor tidak ditemukan');
  }

  async create(dto: CreateExpenseDto, userId: string) {
    await this.assertReferences(dto.locationId, dto.vendorId);
    return this.prisma.locationExpense.create({
      data: { ...dto, expenseDate: day(dto.expenseDate), createdById: userId },
      include: INCLUDE,
    });
  }

  async update(id: string, dto: UpdateExpenseDto) {
    if (!(await this.prisma.locationExpense.count({ where: { id } })))
      throw new NotFoundException('Pengeluaran tidak ditemukan');
    await this.assertReferences(dto.locationId, dto.vendorId);
    return this.prisma.locationExpense.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.expenseDate ? { expenseDate: day(dto.expenseDate) } : {}),
      },
      include: INCLUDE,
    });
  }

  async remove(id: string) {
    if (!(await this.prisma.locationExpense.count({ where: { id } })))
      throw new NotFoundException('Pengeluaran tidak ditemukan');
    await this.prisma.locationExpense.delete({ where: { id } });
  }

  async exportSheets(query: QueryExpenseDto, withBudget: boolean) {
    const where = this.where(query);
    const [rows, spent, location] = await Promise.all([
      this.prisma.locationExpense.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ expenseDate: 'asc' }, { createdAt: 'asc' }],
        take: EXPORT_LIMIT + 1,
      }),
      this.byCategory(where),
      query.locationId
        ? this.prisma.location.findUnique({
            where: { id: query.locationId },
            select: { name: true },
          })
        : null,
    ]);
    if (rows.length > EXPORT_LIMIT)
      throw new BadRequestException(
        `Data melebihi ${EXPORT_LIMIT} baris. Persempit lokasi atau rentang tanggal.`,
      );
    const bold = (value: string): XlsxCell => ({ value, bold: true });
    const money = (value: Prisma.Decimal.Value, isBold = false): XlsxCell => ({
      value: new Prisma.Decimal(value).toNumber(),
      money: true,
      bold: isBold,
    });
    const period = [
      query.from ? `dari ${query.from}` : '',
      query.to ? `sampai ${query.to}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const title: XlsxCell[][] = [
      [bold('Realisasi Pengeluaran Operasional')],
      [
        [
          location?.name ?? 'Semua lokasi',
          query.category ? COST_CATEGORY_LABELS[query.category] : '',
          period,
        ]
          .filter(Boolean)
          .join(' · '),
      ],
      [],
    ];
    const ledger: XlsxSheet = {
      name: 'Pengeluaran',
      columns: [12, 30, 26, 40, 26, 18, 22, 36],
      rows: [
        ...title,
        ['Tanggal', 'Lokasi', 'Kategori', 'Uraian', 'Pemasok', 'Jumlah', 'Dicatat oleh', 'Catatan'].map(bold),
        ...rows.map((row) => [
          row.expenseDate.toISOString().slice(0, 10),
          row.location.name,
          COST_CATEGORY_LABELS[row.category],
          row.description,
          row.vendor?.name ?? '',
          money(row.amount),
          row.createdBy.name,
          row.notes ?? '',
        ]),
        [bold('Total'), null, null, null, null, money(spent.total, true)],
      ],
    };
    const budget =
      withBudget && query.locationId ? await this.budget(query.locationId) : null;
    const recap: XlsxSheet = {
      name: 'Rekap kategori',
      columns: [30, 18, 18, 18, 10],
      rows: [
        ...title,
        budget
          ? ['Kategori', 'Anggaran RAB', 'Realisasi', 'Sisa anggaran', 'Serapan'].map(bold)
          : ['Kategori', 'Realisasi'].map(bold),
        ...COST_CATEGORIES.filter(
          (category) => spent.amounts[category] || budget?.byCategory[category],
        ).map((category) => {
          const actual = spent.amounts[category] ?? new Prisma.Decimal(0);
          if (!budget) return [COST_CATEGORY_LABELS[category], money(actual)];
          const planned = budget.byCategory[category];
          return [
            COST_CATEGORY_LABELS[category],
            money(planned),
            money(actual),
            money(new Prisma.Decimal(planned).minus(actual)),
            { value: planned ? actual.toNumber() / planned : null, percent: true },
          ];
        }),
        budget
          ? [
              bold('Total'),
              money(budget.total, true),
              money(spent.total, true),
              money(new Prisma.Decimal(budget.total).minus(spent.total), true),
              {
                value: budget.total ? spent.total.toNumber() / budget.total : null,
                percent: true,
                bold: true,
              },
            ]
          : [bold('Total'), money(spent.total, true)],
        ...(budget
          ? [[], [`Anggaran dari RAB proyek ${budget.projectCode} — ${budget.projectName}`]]
          : []),
      ],
    };
    return [ledger, recap];
  }
}
