import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CostCategory, Prisma, ProjectStatus, StagePhase } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { paginate } from '../../common/dto/api-response.dto';
import {
  AllocationInputDto,
  CostLineDto,
  CreateProjectDto,
  ProjectLocationDto,
  QueryProjectDto,
  UpdateCostLineDto,
  UpdateProjectDto,
  UpdateProjectLocationDto,
} from './projects.dto';
import {
  COST_CATEGORIES,
  COST_CATEGORY_LABELS,
  PERSONNEL_FIELDS,
  allocationCost,
  capacityTier,
  locationBudget,
  perEventPrice,
  sellingPrice,
} from './project-cost';

const INCLUDE = {
  createdBy: { select: { id: true, name: true } },
  proposals: {
    select: {
      id: true,
      version: true,
      documentNumber: true,
      costTotal: true,
      sellTotal: true,
      createdAt: true,
      revisionReason: true,
      revisedAt: true,
      revisedBy: { select: { id: true, name: true } },
    },
    orderBy: { version: 'desc' as const },
  },
  locations: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      province: { select: { id: true, name: true, code: true } },
      regency: { select: { id: true, name: true } },
      location: { select: { id: true, name: true, status: true } },
      requirements: {
        orderBy: { masterItem: { no: 'asc' as const } },
        include: {
          masterItem: { select: { no: true, category: true, isActive: true } },
          allocations: {
            include: {
              vendor: {
                select: { id: true, code: true, name: true, isActive: true },
              },
            },
            orderBy: { vendor: { code: 'asc' as const } },
          },
        },
      },
      costLines: {
        orderBy: [
          { category: 'asc' },
          { personnelRole: { sort: 'asc', nulls: 'last' } },
          { createdAt: 'asc' },
        ] as Prisma.ProjectCostLineOrderByWithRelationInput[],
      },
    },
  },
} as const;
type DetailedProject = Prisma.ProjectGetPayload<{ include: typeof INCLUDE }>;
const EDITABLE: ProjectStatus[] = ['DRAFT', 'PENYUSUNAN_PENAWARAN'];

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway,
  ) {}

  async list(query: QueryProjectDto) {
    const { page = 1, limit = 20, status, search } = query;
    const where: Prisma.ProjectWhereInput = {
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: ['name', 'code', 'agencyName'].map((field) => ({
              [field]: { contains: search, mode: 'insensitive' },
            })),
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { locations: true, proposals: true } } },
      }),
      this.prisma.project.count({ where }),
    ]);
    return paginate(data, total, page, limit);
  }

  async get(id: string) {
    return this.view(await this.load(id));
  }
  private async load(id: string, tx: Prisma.TransactionClient = this.prisma) {
    const project = await tx.project.findUnique({
      where: { id },
      include: INCLUDE,
    });
    if (!project) throw new NotFoundException('Proyek tidak ditemukan');
    return project;
  }
  private async lock(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id" = ${id} FOR UPDATE`;
    return this.load(id, tx);
  }
  private editable(project: { status: ProjectStatus }) {
    if (!EDITABLE.includes(project.status))
      throw new ConflictException(
        'Proyek sudah diajukan atau ditutup. Gunakan revisi untuk mengubah penawaran yang diajukan.',
      );
  }
  private dates<T extends CreateProjectDto | UpdateProjectDto>(
    dto: T,
    current?: DetailedProject,
  ) {
    const date = (value?: string) => value === null ? null : value ? new Date(value) : undefined;
    const start = dto.startDate === undefined ? current?.startDate : date(dto.startDate);
    const end = dto.endDate === undefined ? current?.endDate : date(dto.endDate);
    if (start && end && start > end)
      throw new BadRequestException(
        'Tanggal selesai harus setelah tanggal mulai',
      );
    return {
      ...dto,
      startDate: date(dto.startDate),
      endDate: date(dto.endDate),
      submissionDeadline: date(dto.submissionDeadline),
    };
  }

  async create(dto: CreateProjectDto, userId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1397313640)::text`;
      const pattern = `^PRJ-${dto.fiscalYear}-([0-9]+)$`;
      const [row] = await tx.$queryRaw<
        { n: bigint }[]
      >`SELECT COALESCE(MAX(SUBSTRING("code" FROM ${pattern})::bigint),0) AS n FROM "Project"`;
      return tx.project.create({
        data: {
          ...this.dates(dto),
          code: `PRJ-${dto.fiscalYear}-${String(row.n + 1n).padStart(4, '0')}`,
          createdById: userId,
        },
      });
    });
    this.changed(result.id);
    return this.get(result.id);
  }
  async update(id: string, dto: UpdateProjectDto) {
    await this.prisma.$transaction(async (tx) => {
      const p = await this.lock(tx, id);
      this.editable(p);
      await tx.project.update({ where: { id }, data: this.dates(dto, p) });
    });
    this.changed(id);
    return this.get(id);
  }

  async saveLocation(
    id: string,
    dto: ProjectLocationDto | UpdateProjectLocationDto,
    locationId?: string,
  ) {
    await this.prisma.$transaction(
      async (tx) => {
        const p = await this.lock(tx, id);
        this.editable(p);
        const existing = locationId
          ? p.locations.find((loc) => loc.id === locationId)
          : null;
        if (locationId && !existing)
          throw new NotFoundException('Lokasi rencana tidak ditemukan');
        const provinceId = dto.provinceId ?? existing?.provinceId;
        if (
          !provinceId ||
          !(await tx.province.count({ where: { id: provinceId } }))
        )
          throw new BadRequestException('Provinsi tidak valid');
        const regencyId =
          dto.regencyId ??
          (dto.provinceId && dto.provinceId !== existing?.provinceId
            ? null
            : existing?.regencyId);
        const regency = regencyId
          ? await tx.regency.findUnique({ where: { id: regencyId } })
          : null;
        if (regencyId && (!regency || regency.provinceId !== provinceId))
          throw new BadRequestException(
            'Kabupaten/kota tidak berada di provinsi tersebut',
          );
        const values = {
          ...dto,
          provinceId,
          regencyId,
          ...(regency ? { city: regency.name } : {}),
        };
        const loc = existing
          ? await tx.projectLocation.update({
              where: { id: existing.id },
              data: values,
            })
          : await tx.projectLocation.create({
              data: { ...(values as ProjectLocationDto), projectId: id },
            });
        const masters = await tx.masterItem.findMany({
          where: { isActive: true },
          orderBy: { no: 'asc' },
        });
        if (!masters.length)
          throw new BadRequestException('Master barang belum diisi');
        const field = `qty${capacityTier(loc.capacity)}` as 'qty100';
        for (const master of masters) {
          const prior = existing?.requirements.find(
            (r) => r.masterItemId === master.id,
          );
          if (
            prior &&
            prior.allocations.reduce((n, a) => n + a.qty, 0) > master[field]
          )
            throw new ConflictException(
              `Alokasi ${master.name} melebihi kebutuhan kapasitas baru. Kurangi alokasi terlebih dahulu.`,
            );
          await tx.projectRequirement.upsert({
            where: {
              projectLocationId_masterItemId: {
                projectLocationId: loc.id,
                masterItemId: master.id,
              },
            },
            create: {
              projectLocationId: loc.id,
              masterItemId: master.id,
              name: master.name,
              unit: master.unit,
              ownership: master.ownership,
              qty: master[field],
            },
            update: {
              name: master.name,
              unit: master.unit,
              qty: master[field],
            },
          });
        }
        // Kebutuhan mengikuti master aktif. Barang yang sudah dinonaktifkan tidak
        // punya penawaran vendor, jadi dihapus bersama alokasinya.
        await tx.projectRequirement.deleteMany({
          where: { projectLocationId: loc.id, masterItem: { isActive: false } },
        });
        await this.syncPersonnelLines(tx, loc);
        await tx.project.update({
          where: { id },
          data: { status: 'PENYUSUNAN_PENAWARAN' },
        });
      },
      { timeout: 30_000 },
    );
    this.changed(id);
    return this.get(id);
  }
  async deleteLocation(id: string, locationId: string) {
    await this.prisma.$transaction(async (tx) => {
      const p = await this.lock(tx, id);
      this.editable(p);
      if (!p.locations.some((loc) => loc.id === locationId))
        throw new NotFoundException('Lokasi rencana tidak ditemukan');
      await tx.projectLocation.delete({ where: { id: locationId } });
    });
    this.changed(id);
    return this.get(id);
  }

  // Baris honor tenaga teknis otomatis: jumlah orang mengikuti master per tier
  // kapasitas; tarif diambil dari master saat baris dibuat dan boleh disesuaikan.
  private async syncPersonnelLines(
    tx: Prisma.TransactionClient,
    loc: { id: string; capacity: number },
  ) {
    const requirement = await tx.masterPersonnelRequirement.findUnique({
      where: { capacity: capacityTier(loc.capacity) },
    });
    const rates = await tx.personnelRate.findMany();
    for (const [role, field, label] of PERSONNEL_FIELDS) {
      const qty = requirement?.[field] ?? 0;
      if (!qty) {
        await tx.projectCostLine.deleteMany({
          where: { projectLocationId: loc.id, personnelRole: role },
        });
        continue;
      }
      await tx.projectCostLine.upsert({
        where: {
          projectLocationId_personnelRole: {
            projectLocationId: loc.id,
            personnelRole: role,
          },
        },
        create: {
          projectLocationId: loc.id,
          category: 'TENAGA_TEKNIS',
          personnelRole: role,
          description: `Honor ${label}`,
          qty,
          unit: 'orang',
          unitPrice: rates.find((rate) => rate.role === role)?.dailyRate ?? 0,
          priceUnit: 'PER_HARI',
        },
        update: { qty },
      });
    }
  }

  private costLine(project: DetailedProject, costId: string) {
    for (const location of project.locations) {
      const line = location.costLines.find((item) => item.id === costId);
      if (line) return line;
    }
    throw new NotFoundException('Baris biaya tidak ditemukan');
  }
  async addCost(id: string, locationId: string, dto: CostLineDto) {
    await this.prisma.$transaction(async (tx) => {
      const p = await this.lock(tx, id);
      this.editable(p);
      if (!p.locations.some((loc) => loc.id === locationId))
        throw new NotFoundException('Lokasi rencana tidak ditemukan');
      await tx.projectCostLine.create({
        data: { ...dto, projectLocationId: locationId },
      });
    });
    this.changed(id);
    return this.get(id);
  }
  async updateCost(id: string, costId: string, dto: UpdateCostLineDto) {
    await this.prisma.$transaction(async (tx) => {
      const p = await this.lock(tx, id);
      this.editable(p);
      const line = this.costLine(p, costId);
      if (
        line.personnelRole &&
        ((dto.qty !== undefined && dto.qty !== line.qty) ||
          (dto.category !== undefined && dto.category !== line.category))
      )
        throw new BadRequestException(
          'Jumlah dan kategori tenaga teknis otomatis mengikuti master per tier kapasitas',
        );
      await tx.projectCostLine.update({ where: { id: costId }, data: dto });
    });
    this.changed(id);
    return this.get(id);
  }
  async removeCost(id: string, costId: string) {
    await this.prisma.$transaction(async (tx) => {
      const p = await this.lock(tx, id);
      this.editable(p);
      if (this.costLine(p, costId).personnelRole)
        throw new BadRequestException(
          'Baris tenaga teknis otomatis tidak dapat dihapus. Ubah tarifnya menjadi 0 bila tidak dipakai.',
        );
      await tx.projectCostLine.delete({ where: { id: costId } });
    });
    this.changed(id);
    return this.get(id);
  }

  private requirement(project: DetailedProject, id: string) {
    for (const location of project.locations) {
      const requirement = location.requirements.find((r) => r.id === id);
      if (requirement) return { location, requirement };
    }
    throw new NotFoundException('Kebutuhan barang tidak ditemukan');
  }
  private async offers(
    masterItemId: string,
    provinceId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    return tx.vendorItem.findMany({
      where: {
        masterItemId,
        masterItem: { isActive: true },
        vendor: { isActive: true, coverages: { some: { provinceId } } },
      },
      include: {
        vendor: {
          select: { id: true, name: true, code: true, categories: true },
        },
        masterItem: { select: { category: true } },
      },
    });
  }
  async candidates(id: string, requirementId: string) {
    const p = await this.load(id);
    const { location, requirement } = this.requirement(p, requirementId);
    const offers = await this.offers(
      requirement.masterItemId,
      location.provinceId,
    );
    const used = await this.prisma.projectAllocation.groupBy({
      by: ['vendorId'],
      where: {
        requirementId: { not: requirementId },
        requirement: {
          masterItemId: requirement.masterItemId,
          projectLocation: { projectId: id },
        },
      },
      _sum: { qty: true },
    });
    const quantities = new Map(
      used.map((row) => [row.vendorId, row._sum.qty ?? 0]),
    );
    return offers
      .filter((offer) =>
        offer.vendor.categories.includes(offer.masterItem.category),
      )
      .map((offer) => ({
        ...offer,
        availableQty: Math.max(
          0,
          offer.qty - (quantities.get(offer.vendorId) ?? 0),
        ),
        effectivePerEvent: allocationCost(
          1,
          offer.unitPrice,
          offer.priceUnit,
          location.days,
        ).toFixed(2),
      }))
      .sort((a, b) =>
        new Prisma.Decimal(a.effectivePerEvent).cmp(b.effectivePerEvent),
      );
  }

  async setAllocations(
    id: string,
    requirementId: string,
    inputs: AllocationInputDto[],
  ) {
    await this.prisma.$transaction(
      async (tx) => {
        const p = await this.lock(tx, id);
        this.editable(p);
        const { location, requirement } = this.requirement(p, requirementId);
        if (inputs.reduce((n, input) => n + input.qty, 0) > requirement.qty)
          throw new BadRequestException(
            'Jumlah alokasi melebihi kebutuhan barang',
          );
        const available = await this.offers(
          requirement.masterItemId,
          location.provinceId,
          tx,
        );
        const vendors = new Set<string>();
        const rows: Prisma.ProjectAllocationCreateManyInput[] = [];
        for (const input of inputs) {
          const offer = available.find(
            (item) => item.id === input.vendorItemId,
          );
          if (
            !offer ||
            !offer.vendor.categories.includes(offer.masterItem.category)
          )
            throw new BadRequestException(
              'Vendor/item tidak aktif, berbeda kategori, atau tidak melayani provinsi lokasi',
            );
          if (vendors.has(offer.vendorId))
            throw new BadRequestException(
              'Satu vendor hanya boleh muncul sekali per item',
            );
          vendors.add(offer.vendorId);
          const usage = await tx.projectAllocation.aggregate({
            where: {
              vendorId: offer.vendorId,
              requirementId: { not: requirementId },
              requirement: {
                masterItemId: requirement.masterItemId,
                projectLocation: { projectId: id },
              },
            },
            _sum: { qty: true },
          });
          if ((usage._sum.qty ?? 0) + input.qty > offer.qty)
            throw new ConflictException(
              `Kapasitas ${offer.vendor.name} tidak mencukupi kebutuhan proyek`,
            );
          rows.push({
            requirementId,
            vendorId: offer.vendorId,
            vendorItemId: offer.id,
            qty: input.qty,
            unitPrice: input.unitPrice ?? offer.unitPrice,
            priceUnit: input.priceUnit ?? offer.priceUnit,
            notes: input.notes,
          });
        }
        await tx.projectAllocation.deleteMany({ where: { requirementId } });
        if (rows.length) await tx.projectAllocation.createMany({ data: rows });
        await tx.project.update({
          where: { id },
          data: { status: 'PENYUSUNAN_PENAWARAN' },
        });
      },
      { timeout: 30_000 },
    );
    this.changed(id);
    return this.get(id);
  }

  async margin(id: string, requirementId: string, marginPct?: number) {
    await this.prisma.$transaction(async (tx) => {
      const p = await this.lock(tx, id);
      this.editable(p);
      this.requirement(p, requirementId);
      await tx.projectRequirement.update({
        where: { id: requirementId },
        data: { marginPct: marginPct ?? null },
      });
    });
    this.changed(id);
    return this.get(id);
  }

  async autoAllocate(id: string, locationId?: string) {
    const result = await this.prisma.$transaction(
      async (tx) => {
        const p = await this.lock(tx, id);
        this.editable(p);
        if (locationId && !p.locations.some((loc) => loc.id === locationId))
          throw new NotFoundException('Lokasi rencana tidak ditemukan');
        const used = new Map<string, number>();
        for (const loc of p.locations)
          for (const req of loc.requirements)
            for (const a of req.allocations) {
              const key = `${a.vendorId}:${req.masterItemId}`;
              used.set(key, (used.get(key) ?? 0) + a.qty);
            }
        let added = 0;
        const missing: { location: string; item: string; qty: number }[] = [];
        for (const loc of p.locations.filter(
          (loc) => !locationId || loc.id === locationId,
        )) {
          for (const req of loc.requirements) {
            if (!req.masterItem.isActive) continue;
            let remaining =
              req.qty -
              req.allocations.reduce((n, allocation) => n + allocation.qty, 0);
            if (remaining <= 0) continue;
            const offers = (
              await this.offers(req.masterItemId, loc.provinceId, tx)
            )
              .filter((o) =>
                o.vendor.categories.includes(o.masterItem.category),
              )
              .sort((a, b) => {
                const priorA = req.allocations.find(
                  (item) => item.vendorId === a.vendorId,
                );
                const priorB = req.allocations.find(
                  (item) => item.vendorId === b.vendorId,
                );
                return allocationCost(
                  1,
                  priorA?.unitPrice ?? a.unitPrice,
                  priorA?.priceUnit ?? a.priceUnit,
                  loc.days,
                ).cmp(
                  allocationCost(
                    1,
                    priorB?.unitPrice ?? b.unitPrice,
                    priorB?.priceUnit ?? b.priceUnit,
                    loc.days,
                  ),
                );
              });
            for (const offer of offers) {
              const key = `${offer.vendorId}:${req.masterItemId}`;
              const qty = Math.min(
                remaining,
                Math.max(0, offer.qty - (used.get(key) ?? 0)),
              );
              if (!qty) continue;
              const prior = req.allocations.find(
                (a) => a.vendorId === offer.vendorId,
              );
              if (prior)
                await tx.projectAllocation.update({
                  where: { id: prior.id },
                  data: { qty: prior.qty + qty },
                });
              else
                await tx.projectAllocation.create({
                  data: {
                    requirementId: req.id,
                    vendorId: offer.vendorId,
                    vendorItemId: offer.id,
                    qty,
                    unitPrice: offer.unitPrice,
                    priceUnit: offer.priceUnit,
                  },
                });
              used.set(key, (used.get(key) ?? 0) + qty);
              remaining -= qty;
              added++;
              if (!remaining) break;
            }
            if (remaining)
              missing.push({
                location: loc.name,
                item: req.name,
                qty: remaining,
              });
          }
        }
        await tx.project.update({
          where: { id },
          data: { status: 'PENYUSUNAN_PENAWARAN' },
        });
        return { added, missing };
      },
      { timeout: 60_000 },
    );
    this.changed(id);
    return { ...result, project: await this.get(id) };
  }

  async submit(id: string) {
    await this.prisma.$transaction(
      async (tx) => {
        const p = await this.lock(tx, id);
        this.editable(p);
        if (!p.locations.length)
          throw new BadRequestException(
            'Tambahkan minimal satu lokasi rencana',
          );
        const view = this.view(p);
        if (view.summary.inactiveLines)
          throw new BadRequestException(
            `Barang ${view.summary.inactiveItems.join(', ')} sudah dinonaktifkan di master barang. Simpan ulang lokasi rencana untuk memperbarui kebutuhan.`,
          );
        if (view.summary.missingLines)
          throw new BadRequestException(
            `${view.summary.missingLines} item belum memiliki alokasi lengkap`,
          );
        if (view.summary.overHps)
          throw new BadRequestException('Total penawaran melebihi HPS proyek');
        if ([view.summary.costTotal, view.summary.sellTotal].some((total) => new Prisma.Decimal(total).gt('9999999999999999.99')))
          throw new BadRequestException('Total proyek melebihi batas nilai yang dapat disimpan');
        const usage = new Map<string, number>();
        for (const loc of p.locations)
          for (const req of loc.requirements) {
            const offers = await this.offers(
              req.masterItemId,
              loc.provinceId,
              tx,
            );
            for (const allocation of req.allocations) {
              const offer = offers.find(
                (o) =>
                  o.vendorId === allocation.vendorId &&
                  o.vendor.categories.includes(o.masterItem.category),
              );
              if (!offer)
                throw new ConflictException(
                  `Pemasok ${allocation.vendor.name} untuk ${req.name} tidak lagi tersedia: vendor nonaktif, kategori atau katalognya berubah, atau tidak melayani provinsi lokasi. Atur ulang alokasi barang tersebut.`,
                );
              const key = `${offer.vendorId}:${req.masterItemId}`;
              const total = (usage.get(key) ?? 0) + allocation.qty;
              usage.set(key, total);
              if (total > offer.qty)
                throw new ConflictException(
                  `Kapasitas vendor ${offer.vendor.name} tidak mencukupi proyek`,
                );
            }
          }
        const version = (p.proposals[0]?.version ?? 0) + 1;
        const documentNumber = `PNW-${p.code}-${String(version).padStart(2, '0')}`;
        const { proposals: _, ...snapshot } = view;
        await tx.projectProposal.create({
          data: {
            projectId: id,
            version,
            documentNumber,
            snapshot: JSON.parse(
              JSON.stringify({ ...snapshot, version, documentNumber }),
            ),
            costTotal: view.summary.costTotal,
            sellTotal: view.summary.sellTotal,
          },
        });
        await tx.project.update({
          where: { id },
          data: { status: 'DIAJUKAN', submittedAt: new Date() },
        });
      },
      { timeout: 60_000 },
    );
    this.changed(id);
    return this.get(id);
  }

  async revise(id: string, reason: string, userId: string) {
    const revisionReason = reason.trim();
    if (revisionReason.length < 5)
      throw new BadRequestException('Isi alasan revisi minimal lima karakter');
    await this.prisma.$transaction(async (tx) => {
      const p = await this.lock(tx, id);
      if (p.status !== 'DIAJUKAN')
        throw new ConflictException(
          'Hanya penawaran diajukan yang dapat direvisi',
        );
      // Alasan melekat pada versi yang direvisi agar tampil di riwayat penawaran.
      if (p.proposals[0])
        await tx.projectProposal.update({
          where: { id: p.proposals[0].id },
          data: { revisionReason, revisedAt: new Date(), revisedById: userId },
        });
      await tx.project.update({
        where: { id },
        data: { status: 'PENYUSUNAN_PENAWARAN' },
      });
    });
    this.changed(id);
    return this.get(id);
  }

  async status(id: string, status: ProjectStatus) {
    const allowed: Partial<Record<ProjectStatus, ProjectStatus[]>> = {
      DRAFT: ['DIBATALKAN'],
      PENYUSUNAN_PENAWARAN: ['DIBATALKAN'],
      DIAJUKAN: ['MENANG', 'KALAH', 'DIBATALKAN'],
      MENANG: ['DIBATALKAN'],
      OPERASIONAL: ['SELESAI'],
    };
    await this.prisma.$transaction(async (tx) => {
      const p = await this.lock(tx, id);
      if (!allowed[p.status]?.includes(status))
        throw new ConflictException(
          `Perubahan ${p.status} menjadi ${status} tidak diizinkan`,
        );
      if (
        status === 'SELESAI' &&
        (!p.locations.length ||
          p.locations.some((loc) => loc.location?.status !== 'CLOSED'))
      )
        throw new ConflictException(
          'Selesaikan serah terima seluruh lokasi sebelum menutup proyek',
        );
      await tx.project.update({ where: { id }, data: { status } });
    });
    this.changed(id);
    return this.get(id);
  }

  async activate(id: string) {
    const ids = await this.prisma.$transaction(
      async (tx) => {
        const p = await this.lock(tx, id);
        if (p.status === 'OPERASIONAL')
          return p.locations
            .map((loc) => loc.locationId)
            .filter((id): id is string => !!id);
        if (p.status !== 'MENANG')
          throw new ConflictException(
            'Aktivasi hanya untuk proyek yang menang',
          );
        if (!p.locations.length || this.view(p).summary.missingLines)
          throw new ConflictException(
            'Lengkapi kebutuhan lokasi sebelum aktivasi',
          );
        const ids: string[] = [];
        for (const loc of p.locations) {
          if (
            !loc.address?.trim() ||
            loc.latitude === null ||
            loc.longitude === null
          )
            throw new BadRequestException(
              `Lengkapi alamat dan koordinat ${loc.name} sebelum aktivasi`,
            );
          if (loc.locationId) {
            ids.push(loc.locationId);
            continue;
          }
          const operational = await tx.location.create({
            data: {
              code: `LOC-${p.code}-${loc.id.slice(0, 8)}`,
              name: loc.name,
              province: loc.province.name,
              city: loc.city,
              address: loc.address,
              latitude: loc.latitude,
              longitude: loc.longitude,
              capacity: loc.capacity,
              startDate: p.startDate,
              endDate: p.endDate,
              metadata: { projectId: p.id, projectLocationId: loc.id },
            },
          });
          const items = await tx.locationItem.createManyAndReturn({
            data: loc.requirements.map((req) => ({
              locationId: operational.id,
              masterItemId: req.masterItemId,
              name: req.name,
              qty: req.qty,
              unit: req.unit,
              ownership: req.ownership,
            })),
            select: { id: true, masterItemId: true },
          });
          const itemMap = new Map(
            items.map((item) => [item.masterItemId, item.id]),
          );
          const supplies: Prisma.LocationSupplyAllocationCreateManyInput[] =
            loc.requirements.flatMap((req) =>
              req.allocations.map((allocation) => ({
                locationItemId: itemMap.get(req.masterItemId)!,
                projectAllocationId: allocation.id,
                vendorId: allocation.vendorId,
                qty: allocation.qty,
                unitPrice: allocation.unitPrice,
                priceUnit: allocation.priceUnit,
              })),
            );
          if (supplies.length)
            await tx.locationSupplyAllocation.createMany({ data: supplies });
          await tx.locationStage.createMany({
            data: Object.values(StagePhase).map((phase) => ({
              locationId: operational.id,
              phase,
            })),
          });
          await tx.projectLocation.update({
            where: { id: loc.id },
            data: { locationId: operational.id },
          });
          ids.push(operational.id);
        }
        await tx.project.update({
          where: { id },
          data: { status: 'OPERASIONAL' },
        });
        return ids;
      },
      { timeout: 60_000 },
    );
    for (const locationId of ids)
      this.events.emitLocationUpdated(locationId, null);
    this.changed(id);
    return this.get(id);
  }

  async proposal(id: string, version: number) {
    const proposal = await this.prisma.projectProposal.findUnique({
      where: { projectId_version: { projectId: id, version } },
    });
    if (!proposal)
      throw new NotFoundException('Versi penawaran tidak ditemukan');
    return proposal;
  }

  // RAB internal: setiap harga dinyatakan per event (harga harian × jumlah hari).
  async rab(id: string) {
    const view = this.view(await this.load(id));
    const rupiah = (value: Prisma.Decimal.Value) =>
      `Rp${new Prisma.Decimal(value).toNumber().toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
    const locations = view.locations.map((location) => {
      const basis = (price: Prisma.Decimal.Value, unit: string) =>
        unit === 'PER_HARI'
          ? `${rupiah(price)}/hari × ${location.days} hari`
          : 'Per event';
      const costLines = (match: (category: CostCategory) => boolean) =>
        location.costLines
          .filter((line) => match(line.category))
          .map((line) => ({
            description: line.description,
            detail: [COST_CATEGORY_LABELS[line.category], line.notes]
              .filter(Boolean)
              .join(' · '),
            qty: line.qty,
            unit: line.unit,
            basis: basis(line.unitPrice, line.priceUnit),
            perEventPrice: line.perEventPrice,
            subtotal: line.subtotal,
            missing: false,
          }));
      const sarpras = location.requirements.flatMap((req) => [
        ...req.allocations.map((allocation) => ({
          description: req.name,
          detail: allocation.vendor.name,
          qty: allocation.qty,
          unit: req.unit,
          basis: basis(allocation.unitPrice, allocation.priceUnit),
          perEventPrice: perEventPrice(
            allocation.unitPrice,
            allocation.priceUnit,
            location.days,
          ).toFixed(2),
          subtotal: allocation.subtotal,
          missing: false,
        })),
        ...(req.missingQty
          ? [
              {
                description: req.name,
                detail: 'Belum dialokasikan',
                qty: req.missingQty,
                unit: req.unit,
                basis: '-',
                perEventPrice: '0.00',
                subtotal: '0.00',
                missing: true,
              },
            ]
          : []),
      ]);
      const sections = [
        {
          key: 'SARPRAS',
          title: 'Sewa sarpras',
          lines: [...sarpras, ...costLines((c) => c === 'SEWA_SARPRAS')],
        },
        {
          key: 'TENAGA_TEKNIS',
          title: 'Tenaga teknis',
          lines: costLines((c) => c === 'TENAGA_TEKNIS'),
        },
        {
          key: 'OPERASIONAL',
          title: 'Operasional & lain-lain',
          lines: costLines(
            (c) => c !== 'SEWA_SARPRAS' && c !== 'TENAGA_TEKNIS',
          ),
        },
      ].map((section) => ({
        ...section,
        total: section.lines
          .reduce((sum, line) => sum.plus(line.subtotal), new Prisma.Decimal(0))
          .toFixed(2),
      }));
      return {
        id: location.id,
        name: location.name,
        city: location.city,
        province: location.province.name,
        capacity: location.capacity,
        days: location.days,
        locationId: location.locationId,
        sections,
        rabTotal: location.rabTotal,
        sellTotal: location.sellTotal,
        netProfit: location.netProfit,
      };
    });
    const sectionTotal = (key: string) =>
      locations
        .reduce(
          (sum, location) =>
            sum.plus(location.sections.find((s) => s.key === key)!.total),
          new Prisma.Decimal(0),
        )
        .toFixed(2);
    const sell = new Prisma.Decimal(view.summary.sellTotal);
    return {
      project: {
        id: view.id,
        code: view.code,
        name: view.name,
        agencyName: view.agencyName,
        fiscalYear: view.fiscalYear,
        status: view.status,
        hpsAmount: view.hpsAmount,
      },
      locations,
      summary: {
        sarprasTotal: sectionTotal('SARPRAS'),
        personnelTotal: sectionTotal('TENAGA_TEKNIS'),
        operationalTotal: sectionTotal('OPERASIONAL'),
        rabTotal: view.summary.rabTotal,
        sellTotal: view.summary.sellTotal,
        netProfit: view.summary.netProfit,
        marginPct: sell.isZero()
          ? null
          : new Prisma.Decimal(view.summary.netProfit)
              .div(sell)
              .mul(100)
              .toFixed(2),
        missingLines: view.summary.missingLines,
      },
    };
  }

  // Anggaran RAB dibandingkan pengeluaran yang dicatat di lokasi operasional hasil aktivasi.
  async realization(id: string) {
    const project = await this.load(id);
    const linked = project.locations.flatMap((loc) =>
      loc.locationId ? [loc.locationId] : [],
    );
    const spent = linked.length
      ? await this.prisma.locationExpense.groupBy({
          by: ['locationId', 'category'],
          where: { locationId: { in: linked } },
          _sum: { amount: true },
        })
      : [];
    const zero = () => new Prisma.Decimal(0);
    const totals = Object.fromEntries(
      COST_CATEGORIES.map((category) => [category, { budget: zero(), actual: zero() }]),
    ) as Record<CostCategory, { budget: Prisma.Decimal; actual: Prisma.Decimal }>;
    const row = (category: CostCategory, budget: Prisma.Decimal, actual: Prisma.Decimal) => ({
      category,
      label: COST_CATEGORY_LABELS[category],
      budget: budget.toFixed(2),
      actual: actual.toFixed(2),
      variance: budget.minus(actual).toFixed(2),
    });
    const locations = project.locations.map((loc) => {
      const budget = locationBudget(loc);
      let budgetTotal = zero(),
        actualTotal = zero();
      const categories = COST_CATEGORIES.flatMap((category) => {
        const actual = new Prisma.Decimal(
          spent.find(
            (item) =>
              item.locationId === loc.locationId && item.category === category,
          )?._sum.amount ?? 0,
        );
        budgetTotal = budgetTotal.plus(budget[category]);
        actualTotal = actualTotal.plus(actual);
        totals[category].budget = totals[category].budget.plus(budget[category]);
        totals[category].actual = totals[category].actual.plus(actual);
        return budget[category].isZero() && actual.isZero()
          ? []
          : [row(category, budget[category], actual)];
      });
      return {
        projectLocationId: loc.id,
        name: loc.name,
        locationId: loc.locationId,
        categories,
        budgetTotal: budgetTotal.toFixed(2),
        actualTotal: actualTotal.toFixed(2),
        variance: budgetTotal.minus(actualTotal).toFixed(2),
      };
    });
    const budgetTotal = COST_CATEGORIES.reduce((sum, c) => sum.plus(totals[c].budget), zero());
    const actualTotal = COST_CATEGORIES.reduce((sum, c) => sum.plus(totals[c].actual), zero());
    return {
      activated: linked.length > 0,
      locations,
      categories: COST_CATEGORIES.filter(
        (c) => !totals[c].budget.isZero() || !totals[c].actual.isZero(),
      ).map((c) => row(c, totals[c].budget, totals[c].actual)),
      budgetTotal: budgetTotal.toFixed(2),
      actualTotal: actualTotal.toFixed(2),
      variance: budgetTotal.minus(actualTotal).toFixed(2),
    };
  }

  private view(project: DetailedProject) {
    let costTotal = new Prisma.Decimal(0),
      sellTotal = new Prisma.Decimal(0),
      extraTotal = new Prisma.Decimal(0),
      missingLines = 0,
      inactiveLines = 0;
    const inactiveItems = new Set<string>();
    const locations = project.locations.map((location) => {
      let locationCost = new Prisma.Decimal(0),
        locationSell = new Prisma.Decimal(0);
      const requirements = location.requirements.map((requirement) => {
        const cost = requirement.allocations.reduce(
          (sum, allocation) =>
            sum.plus(
              allocationCost(
                allocation.qty,
                allocation.unitPrice,
                allocation.priceUnit,
                location.days,
              ),
            ),
          new Prisma.Decimal(0),
        );
        const markup = requirement.marginPct ?? project.defaultMarginPct;
        const sell = sellingPrice(cost, markup);
        const allocatedQty = requirement.allocations.reduce(
          (n, allocation) => n + allocation.qty,
          0,
        );
        const missingQty = Math.max(0, requirement.qty - allocatedQty);
        // Master nonaktif tidak bisa dialokasikan; baris ini menunggu lokasi
        // disimpan ulang, bukan alokasi tambahan.
        if (
          !requirement.masterItem.isActive &&
          (requirement.qty > 0 || requirement.allocations.length > 0)
        ) {
          inactiveLines++;
          inactiveItems.add(requirement.name);
        } else if (missingQty) missingLines++;
        locationCost = locationCost.plus(cost);
        locationSell = locationSell.plus(sell);
        return {
          ...requirement,
          effectiveMarginPct: markup.toFixed(2),
          allocatedQty,
          missingQty,
          costTotal: cost.toFixed(2),
          sellTotal: sell.toFixed(2),
          allocations: requirement.allocations.map((allocation) => ({
            ...allocation,
            subtotal: allocationCost(
              allocation.qty,
              allocation.unitPrice,
              allocation.priceUnit,
              location.days,
            ).toFixed(2),
          })),
        };
      });
      // Biaya tenaga teknis & operasional masuk RAB internal, bukan harga penawaran.
      const costLines = location.costLines.map((line) => ({
        ...line,
        perEventPrice: perEventPrice(
          line.unitPrice,
          line.priceUnit,
          location.days,
        ).toFixed(2),
        subtotal: allocationCost(
          line.qty,
          line.unitPrice,
          line.priceUnit,
          location.days,
        ).toFixed(2),
      }));
      const extra = costLines.reduce(
        (sum, line) => sum.plus(line.subtotal),
        new Prisma.Decimal(0),
      );
      const rab = locationCost.plus(extra);
      costTotal = costTotal.plus(locationCost);
      sellTotal = sellTotal.plus(locationSell);
      extraTotal = extraTotal.plus(extra);
      return {
        ...location,
        requirements,
        costLines,
        costTotal: locationCost.toFixed(2),
        sellTotal: locationSell.toFixed(2),
        extraTotal: extra.toFixed(2),
        rabTotal: rab.toFixed(2),
        netProfit: locationSell.minus(rab).toFixed(2),
      };
    });
    const rabTotal = costTotal.plus(extraTotal);
    return {
      ...project,
      locations,
      summary: {
        costTotal: costTotal.toFixed(2),
        sellTotal: sellTotal.toFixed(2),
        profit: sellTotal.minus(costTotal).toFixed(2),
        extraTotal: extraTotal.toFixed(2),
        rabTotal: rabTotal.toFixed(2),
        netProfit: sellTotal.minus(rabTotal).toFixed(2),
        missingLines,
        inactiveLines,
        inactiveItems: [...inactiveItems],
        overHps: project.hpsAmount !== null && sellTotal.gt(project.hpsAmount),
      },
    };
  }

  private changed(id: string) {
    this.events.server?.to('global').emit('project:updated', { projectId: id });
  }
}
