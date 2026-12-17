import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { UserRole, LocationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { syncInstallationStageFromItems } from '../../common/utils/installation-progress.util';
import { lockLocation } from '../../common/utils/lock-location.util';
import { CreateLocationDto } from './dto/create-location.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import { QueryLocationDto } from './dto/query-location.dto';
import {
  CreateLocationItemDto,
  UpdateLocationItemDto,
  UpdateCapacityDto,
} from './dto/location-item.dto';
import { paginate } from '../../common/dto/api-response.dto';

const LOCATION_SELECT = {
  id: true,
  code: true,
  name: true,
  province: true,
  city: true,
  address: true,
  latitude: true,
  longitude: true,
  status: true,
  capacity: true,
  startDate: true,
  endDate: true,
  coordinatorId: true,
  coordinator: {
    select: { id: true, name: true, phone: true, email: true },
  },
  metadata: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class LocationsService {
  constructor(private prisma: PrismaService, private events: EventsGateway) {}

  // ──────────────────────────────────────────────────────────
  // CRUD
  // ──────────────────────────────────────────────────────────

  private canViewProcurement(user?: { role?: UserRole; locationId?: string | null }): boolean {
    return !user?.locationId && (user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.LOGISTICS);
  }

  private locationSelectFor(user?: { role?: UserRole; locationId?: string | null }) {
    if (!this.canViewProcurement(user)) return LOCATION_SELECT;
    return {
      ...LOCATION_SELECT,
      projectLocation: {
        select: {
          id: true,
          project: { select: { id: true, code: true, name: true, status: true } },
        },
      },
    };
  }

  async findAll(
    query: QueryLocationDto,
    user?: { role?: UserRole; locationId?: string | null },
  ) {
    const { page = 1, limit = 20, province, city, status, search, locationId, source } = query;
    const skip = (page - 1) * limit;
    const allowSource = this.canViewProcurement(user);

    const where: Prisma.LocationWhereInput = {
      ...(locationId ? { id: locationId } : {}),
      ...(province ? { province: { contains: province, mode: 'insensitive' as const } } : {}),
      ...(city ? { city: { contains: city, mode: 'insensitive' as const } } : {}),
      ...(status ? { status } : {}),
      ...(allowSource && source === 'PROJECT' ? { projectLocation: { isNot: null } } : {}),
      ...(allowSource && source === 'MANUAL' ? { projectLocation: { is: null } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { code: { contains: search, mode: 'insensitive' as const } },
              { city: { contains: search, mode: 'insensitive' as const } },
              { province: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [data, total, groups] = await Promise.all([
      this.prisma.location.findMany({
        where,
        select: this.locationSelectFor(user),
        skip,
        take: limit,
        orderBy: [{ province: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.location.count({ where }),
      this.prisma.location.groupBy({ by: ['status'], where: { ...where, status: undefined }, _count: true }),
    ]);

    return { ...paginate(data, total, page, limit), summary: { total: groups.reduce((n, row) => n + row._count, 0), byStatus: Object.fromEntries(groups.map((row) => [row.status, row._count])) } };
  }

  async findOptions(locationId?: string) {
    return this.prisma.location.findMany({
      where: locationId ? { id: locationId } : undefined,
      select: {
        id: true,
        code: true,
        name: true,
        province: true,
        city: true,
        status: true,
        capacity: true,
        startDate: true,
        endDate: true,
      },
      orderBy: [{ province: 'asc' }, { name: 'asc' }],
    });
  }

  async findOne(id: string, user?: { role?: UserRole; locationId?: string | null }) {
    const loc = await this.prisma.location.findUnique({
      where: { id },
      select: this.locationSelectFor(user),
    });
    if (!loc) throw new NotFoundException('Lokasi tidak ditemukan');
    return loc;
  }

  private parseOptionalDate(value: string | undefined, label: string): Date | null | undefined {
    if (value === undefined) return undefined;
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`${label} tidak valid`);
    }
    return parsed;
  }

  private assertDateRange(startDate: Date | null | undefined, endDate: Date | null | undefined) {
    if (startDate && endDate && endDate.getTime() < startDate.getTime()) {
      throw new BadRequestException('Tanggal selesai harus sama atau setelah tanggal mulai');
    }
  }

  async create(dto: CreateLocationDto) {
    const code = dto.code.trim();
    const existing = await this.prisma.location.findUnique({
      where: { code },
    });
    if (existing) throw new ConflictException('Kode lokasi sudah digunakan');

    const startDate = this.parseOptionalDate(dto.startDate, 'Tanggal mulai');
    const endDate = this.parseOptionalDate(dto.endDate, 'Tanggal selesai');
    this.assertDateRange(startDate, endDate);

    const location = await this.prisma.$transaction(async (tx) => {
      const created = await tx.location.create({
        data: {
          ...dto,
          code,
          startDate: startDate ?? undefined,
          endDate: endDate ?? undefined,
        },
        select: LOCATION_SELECT,
      });
      if (created.capacity > 0) {
        await this.syncItemsFromMaster(created.id, created.capacity, tx);
        await syncInstallationStageFromItems(tx, created.id);
      }
      return tx.location.findUniqueOrThrow({ where: { id: created.id }, select: LOCATION_SELECT });
    });
    this.events.emitLocationUpdated(location.id, location);
    return location;
  }

  async update(id: string, dto: UpdateLocationDto) {
    const existing = await this.findOne(id);
    const nextCode = dto.code !== undefined ? dto.code.trim() : undefined;
    if (nextCode && nextCode !== existing.code) {
      const dup = await this.prisma.location.findUnique({ where: { code: nextCode } });
      if (dup) throw new ConflictException('Kode lokasi sudah digunakan');
    }

    const startDate = this.parseOptionalDate(dto.startDate, 'Tanggal mulai');
    const endDate = this.parseOptionalDate(dto.endDate, 'Tanggal selesai');
    const effectiveStart = startDate === undefined ? existing.startDate : startDate;
    const effectiveEnd = endDate === undefined ? existing.endDate : endDate;
    this.assertDateRange(effectiveStart, effectiveEnd);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.location.update({
        where: { id },
        data: {
          ...dto,
          ...(nextCode !== undefined ? { code: nextCode } : {}),
          ...(startDate !== undefined ? { startDate } : {}),
          ...(endDate !== undefined ? { endDate } : {}),
        },
      });
      // PATCH umum dan PATCH capacity wajib memakai aturan kuantitas yang sama.
      if (dto.capacity !== undefined) {
        await this.syncItemsFromMaster(id, dto.capacity, tx);
        await syncInstallationStageFromItems(tx, id);
      }
      return tx.location.findUniqueOrThrow({ where: { id }, select: LOCATION_SELECT });
    });
    this.events.emitLocationUpdated(id, updated);
    return updated;
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.$transaction(async (tx) => {
      await lockLocation(tx, id);
      if (await tx.projectLocation.count({ where: { locationId: id, project: { status: { notIn: ['SELESAI', 'DIBATALKAN'] } } } })) {
        throw new ConflictException('Lokasi masih terhubung ke proyek aktif. Selesaikan proyek sebelum menghapus lokasi.');
      }
      if (await tx.locationExpense.count({ where: { locationId: id } })) {
        throw new ConflictException('Lokasi memiliki catatan pengeluaran operasional. Catatan keuangan harus disimpan sehingga lokasi tidak dapat dihapus.');
      }
      // FK SetNull tidak boleh mengubah akun lokal menjadi akun cakupan global.
      await tx.userSession.updateMany({ where: { user: { locationId: id }, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.user.updateMany({ where: { locationId: id }, data: { isActive: false } });
      await tx.location.delete({ where: { id } });
    });
    this.events.disconnectLocation(id);
    this.events.emitLocationUpdated(id, null);
  }

  // ──────────────────────────────────────────────────────────
  // STATS
  // ──────────────────────────────────────────────────────────

  async getStatsSummary(
    locationId?: string,
    user?: { role?: UserRole; locationId?: string | null },
  ) {
    const now = new Date();
    const delayCutoff = new Date(now.getTime() - 86_400_000);
    const openStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ESCALATED'] as const;
    const role = user?.role;
    const canViewExpenses =
      role === UserRole.SUPER_ADMIN ||
      role === UserRole.LOGISTICS ||
      role === UserRole.COORDINATOR;
    const canViewProcurement =
      !locationId &&
      !user?.locationId &&
      (role === UserRole.SUPER_ADMIN || role === UserRole.LOGISTICS);

    const [
      locations,
      openTickets,
      resolvedTickets,
      overdueTickets,
      criticalTickets,
      itemAgg,
      shipmentsByStatus,
      pendingBeritaAcara,
      candidateDelayedLocations,
      expenseAgg,
      projectsByStatus,
      totalVendors,
    ] = await Promise.all([
      this.prisma.location.groupBy({
        by: ['status'],
        where: locationId ? { id: locationId } : {},
        _count: { id: true },
      }),
      this.prisma.incidentTicket.count({
        where: { ...(locationId ? { locationId } : {}), status: { in: [...openStatuses] } },
      }),
      this.prisma.incidentTicket.count({
        where: { ...(locationId ? { locationId } : {}), status: { in: ['RESOLVED', 'CLOSED'] } },
      }),
      this.prisma.incidentTicket.count({
        where: {
          ...(locationId ? { locationId } : {}),
          status: { in: [...openStatuses] },
          slaExpiresAt: { lt: now },
        },
      }),
      this.prisma.incidentTicket.count({
        where: {
          ...(locationId ? { locationId } : {}),
          status: { in: [...openStatuses] },
          severity: 'CRITICAL',
        },
      }),
      this.prisma.locationItem.aggregate({
        where: locationId ? { locationId } : {},
        _avg: { installationPct: true },
      }),
      this.prisma.logisticsShipment.groupBy({
        by: ['status'],
        where: locationId ? { destinationLocationId: locationId } : {},
        _count: { id: true },
      }),
      this.prisma.beritaAcara.count({
        where: {
          ...(locationId ? { locationId } : {}),
          status: 'PENDING_APPROVAL',
        },
      }),
      this.prisma.location.findMany({
        where: {
          ...(locationId ? { id: locationId } : {}),
          status: { notIn: ['READY', 'CLOSED'] },
          startDate: { lt: delayCutoff },
        },
        select: {
          id: true,
          locationItems: { select: { installationPct: true } },
        },
      }),
      canViewExpenses
        ? this.prisma.locationExpense.aggregate({
            where: locationId ? { locationId } : {},
            _count: { id: true },
            _sum: { amount: true },
          })
        : Promise.resolve(null),
      canViewProcurement
        ? this.prisma.project.groupBy({
            by: ['status'],
            _count: { id: true },
          })
        : Promise.resolve(null),
      canViewProcurement ? this.prisma.vendor.count() : Promise.resolve(null),
    ]);

    const byStatus: Record<string, number> = {
      PREPARATION: 0,
      INSTALLATION_IN_PROGRESS: 0,
      READY: 0,
      CLOSED: 0,
    };
    let total = 0;
    for (const g of locations) {
      byStatus[g.status] = g._count.id;
      total += g._count.id;
    }

    const shipMap: Record<string, number> = {};
    let shipTotal = 0;
    for (const g of shipmentsByStatus) {
      shipMap[g.status] = g._count.id;
      shipTotal += g._count.id;
    }

    const delayedLocations = candidateDelayedLocations.filter((loc) => {
      if (loc.locationItems.length === 0) return true;
      const sum = loc.locationItems.reduce((acc, i) => acc + i.installationPct, 0);
      return Math.round(sum / loc.locationItems.length) < 20;
    }).length;

    const avgInstallation = Math.round(itemAgg._avg.installationPct ?? 0);

    const expensesSummary = expenseAgg
      ? {
          count: expenseAgg._count.id,
          totalAmount: Number(expenseAgg._sum.amount ?? 0),
        }
      : null;

    let procurementSummary: {
      totalProjects: number;
      activeProjects: number;
      draftProjects: number;
      completedProjects: number;
      totalVendors: number;
    } | null = null;

    if (projectsByStatus !== null && totalVendors !== null) {
      const pMap: Record<string, number> = {};
      let pTotal = 0;
      for (const g of projectsByStatus) {
        pMap[g.status] = g._count.id;
        pTotal += g._count.id;
      }
      procurementSummary = {
        totalProjects: pTotal,
        activeProjects:
          (pMap['PENYUSUNAN_PENAWARAN'] ?? 0) +
          (pMap['DIAJUKAN'] ?? 0) +
          (pMap['MENANG'] ?? 0) +
          (pMap['OPERASIONAL'] ?? 0),
        draftProjects: pMap['DRAFT'] ?? 0,
        completedProjects: pMap['SELESAI'] ?? 0,
        totalVendors,
      };
    }

    return {
      totalLocations: total,
      activeLocations: byStatus['READY'] ?? 0,
      byStatus,
      openTickets,
      resolvedTickets,
      overdueTickets,
      criticalTickets,
      installationProgress: avgInstallation,
      delayedLocations,
      shipmentInTransit: shipMap['IN_TRANSIT'] ?? 0,
      shipmentSummary: {
        total: shipTotal,
        packing: shipMap['PACKING'] ?? 0,
        inTransit: shipMap['IN_TRANSIT'] ?? 0,
        arrived: shipMap['ARRIVED'] ?? 0,
        received: shipMap['RECEIVED'] ?? 0,
        returned: shipMap['RETURNED'] ?? 0,
      },
      pendingBeritaAcara,
      expensesSummary,
      procurementSummary,
    };
  }

  async getStatsProvince(locationId?: string) {
    const locations = await this.prisma.location.findMany({
      where: locationId ? { id: locationId } : {},
      select: {
        province: true,
        status: true,
        _count: { select: { incidentTickets: { where: { status: { notIn: ['RESOLVED', 'CLOSED'] } } } } },
      },
    });

    const map = new Map<string, Record<LocationStatus | 'total' | 'issues', number>>();

    for (const loc of locations) {
      if (!map.has(loc.province)) {
        map.set(loc.province, {
          total: 0,
          issues: 0,
          PREPARATION: 0,
          INSTALLATION_IN_PROGRESS: 0,
          READY: 0,
          CLOSED: 0,
        });
      }
      const entry = map.get(loc.province)!;
      entry.total++;
      entry.issues += loc._count.incidentTickets;
      entry[loc.status]++;
    }

    return Array.from(map.entries()).map(([province, counts]) => ({
      province,
      total: counts.total,
      ready: counts.READY,
      active: counts.READY, // alias untuk kompatibilitas frontend
      issues: counts.issues,
      preparation: counts.PREPARATION,
      installationInProgress: counts.INSTALLATION_IN_PROGRESS,
    }));
  }

  // ──────────────────────────────────────────────────────────
  // ITEMS (barang di lokasi)
  // ──────────────────────────────────────────────────────────

  async getItems(locationId: string) {
    await this.findOne(locationId);
    return this.prisma.locationItem.findMany({
      where: { locationId },
      include: { supplyAllocations: { select: { id: true, qty: true, vendor: { select: { id: true, name: true, code: true } } } } },
      orderBy: { name: 'asc' },
    });
  }

  async getAllItems(locationId?: string) {
    return this.prisma.locationItem.findMany({
      where: locationId ? { locationId } : {},
      include: { location: { select: { id: true, name: true, province: true } } },
      orderBy: [{ location: { province: 'asc' } }, { name: 'asc' }],
    });
  }

  async createItem(locationId: string, dto: CreateLocationItemDto) {
    await this.findOne(locationId);
    const created = await this.prisma.$transaction(async (tx) => {
      await lockLocation(tx, locationId);
      const item = await tx.locationItem.create({ data: { ...dto, locationId } });
      await syncInstallationStageFromItems(tx, locationId);
      return item;
    });
    this.events.emitInstallationUpdated(locationId, created);
    return created;
  }

  async updateItem(locationId: string, itemId: string, dto: UpdateLocationItemDto) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await lockLocation(tx, locationId);
      const item = await tx.locationItem.findFirst({ where: { id: itemId, locationId } });
      if (!item) throw new NotFoundException('Item tidak ditemukan');
      const result = await tx.locationItem.update({ where: { id: itemId }, data: dto });
      await syncInstallationStageFromItems(tx, locationId);
      return result;
    });
    this.events.emitInstallationUpdated(locationId, updated);
    return updated;
  }

  async deleteItem(locationId: string, itemId: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockLocation(tx, locationId);
      const item = await tx.locationItem.findFirst({ where: { id: itemId, locationId } });
      if (!item) throw new NotFoundException('Item tidak ditemukan');
      await tx.locationItem.delete({ where: { id: itemId } });
      await syncInstallationStageFromItems(tx, locationId);
    });
    this.events.emitInstallationUpdated(locationId, null);
  }

  async updateCapacity(id: string, dto: UpdateCapacityDto) {
    await this.findOne(id);
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.location.update({ where: { id }, data: { capacity: dto.capacity } });
      const updatedItems = await this.syncItemsFromMaster(id, dto.capacity, tx);
      await syncInstallationStageFromItems(tx, id);
      const location = await tx.location.findUniqueOrThrow({ where: { id }, select: LOCATION_SELECT });
      return { location, updatedItems };
    });
    this.events.emitLocationUpdated(id, result.location);
    this.events.emitInstallationUpdated(id, null);
    return result;
  }

  // ──────────────────────────────────────────────────────────
  // ITEM STANDAR — MASTER DATA
  // Sumber: Lampiran E Kepsesma BKN No 240 Tahun 2026
  // (38 item, tier 100–500 peserta/sesi)
  // ──────────────────────────────────────────────────────────

  // Kapasitas riil dibulatkan ke atas ke tier terdekat (100/200/300/400/500)
  private tierForCapacity(capacity: number): 100 | 200 | 300 | 400 | 500 {
    const tier = Math.ceil(Math.max(capacity, 1) / 100) * 100;
    return Math.min(Math.max(tier, 100), 500) as 100 | 200 | 300 | 400 | 500;
  }

  // Upsert LocationItem berdasarkan ID master; nama dipakai untuk migrasi barang lama.
  // Item yang sudah terhubung
  // di-update kuantitasnya, yang belum ada dibuat. Item kustom dibiarkan.
  private async syncItemsFromMaster(locationId: string, capacity: number, prisma: Prisma.TransactionClient) {
    const tier = this.tierForCapacity(capacity);
    const qtyField = `qty${tier}` as 'qty100' | 'qty200' | 'qty300' | 'qty400' | 'qty500';

    const masterItems = await prisma.masterItem.findMany({
      where: { isActive: true },
      orderBy: { no: 'asc' },
    });

    const existing = await prisma.locationItem.findMany({
      where: { locationId },
      select: { id: true, name: true, masterItemId: true },
    });
    const byMaster = new Map(existing.filter((i) => i.masterItemId).map((i) => [i.masterItemId, i.id]));
    const byName = new Map(existing.filter((i) => !i.masterItemId).map((i) => [i.name, i.id]));

    const results: Awaited<ReturnType<typeof prisma.locationItem.create>>[] = [];
    for (const m of masterItems) {
      const qty = m[qtyField];
      const existingId = byMaster.get(m.id) ?? byName.get(m.name);

      if (existingId) {
        results.push(
          await prisma.locationItem.update({
            where: { id: existingId },
            data: { qty, name: m.name, unit: m.unit, masterItemId: m.id },
          }),
        );
      } else {
        results.push(
          await prisma.locationItem.create({
            data: {
              locationId,
              masterItemId: m.id,
              name: m.name,
              qty,
              unit: m.unit,
              ownership: m.ownership,
              condition: 'BAIK',
              installationPct: 0,
            },
          }),
        );
      }
    }
    return results;
  }

  // Endpoint seed-standard: generate/sinkron item dari master data.
  // Bila `capacity` dikirim dari dialog, kapasitas lokasi ikut diperbarui
  // sehingga pilihan pengguna benar-benar dipakai (bukan diabaikan).
  async seedStandardItems(locationId: string, capacity?: number) {
    const loc = await this.prisma.location.findUnique({
      where: { id: locationId },
      select: { capacity: true },
    });
    if (!loc) throw new NotFoundException('Lokasi tidak ditemukan');

    const effectiveCapacity = capacity ?? loc.capacity;
    const results = await this.prisma.$transaction(async (tx) => {
      await lockLocation(tx, locationId);
      if (capacity !== undefined && capacity !== loc.capacity) {
        await tx.location.update({ where: { id: locationId }, data: { capacity } });
      }
      const items = await this.syncItemsFromMaster(locationId, effectiveCapacity, tx);
      await syncInstallationStageFromItems(tx, locationId);
      return items;
    });
    this.events.emitLocationUpdated(locationId, null);
    this.events.emitInstallationUpdated(locationId, null);
    return results;
  }

  // Master item standar (untuk halaman referensi/admin)
  async getMasterItems() {
    return this.prisma.masterItem.findMany({
      where: { isActive: true },
      orderBy: { no: 'asc' },
    });
  }

  // Geo boundaries (data statis — bisa diganti dengan data GeoJSON nyata)
  getGeoBoundaries() {
    return {
      type: 'FeatureCollection',
      features: [],
      message: 'GeoJSON boundaries akan diisi setelah data shapefile provinsi tersedia',
    };
  }

}
