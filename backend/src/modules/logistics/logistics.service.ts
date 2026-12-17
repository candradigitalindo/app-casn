import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { InventoryCategory, Prisma, ShipmentStatus, StageStatus } from '@prisma/client';
import { syncLocationStatusFromStages } from '../../common/utils/location-status.util';

function categoryFromItemName(name: string): InventoryCategory {
  const n = name.toLowerCase();
  if (n.includes('laptop')) return 'LAPTOP_CLIENT';
  if (n.includes('server')) return 'SERVER';
  if (n.includes('ups')) return 'UPS';
  if (n.includes('jaringan') || n.includes('switch') || n.includes('router') || n.includes('bandwidth') || n.includes('internet') || n.includes('lan')) return 'NETWORK';
  if (n.includes('metal detector')) return 'METAL_DETECTOR';
  if (n.includes('cctv')) return 'CCTV';
  if (n.includes('tenda')) return 'TENTA';
  if (n.includes('ac ') || n.startsWith('ac') || n.includes('air conditioner')) return 'AC';
  if (n.includes('genset') || n.includes('generator')) return 'GENERATOR';
  return 'OTHER';
}
import {
  CreateShipmentDto,
  UpdateShipmentDto,
  QueryShipmentDto,
  LogisticsOverviewDto,
} from './dto/shipment.dto';
import { CreateInventoryItemDto } from './dto/inventory.dto';
import { paginate } from '../../common/dto/api-response.dto';

const SHIPMENT_SELECT = {
  id: true,
  shipmentNumber: true,
  originWarehouseId: true,
  destinationLocationId: true,
  destination: { select: { id: true, name: true, province: true, city: true } },
  createdById: true,
  createdBy: { select: { id: true, name: true } },
  status: true,
  manifestItems: true,
  trackingNotes: true,
  shippedAt: true,
  arrivedAt: true,
  receivedBy: true,
  receivedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class LogisticsService {
  constructor(private prisma: PrismaService, private events: EventsGateway) {}

  async overview(query: LogisticsOverviewDto) {
    const { page = 1, limit = 20, search, province, destinationLocationId, status } = query;
    const base: Prisma.LocationWhereInput = {
      ...(destinationLocationId ? { id: destinationLocationId } : {}),
      ...(province ? { province } : {}),
      ...(search ? { OR: ['name','code','city','province'].map((field) => ({ [field]: { contains: search, mode: 'insensitive' } })) } : {}),
    };
    const priority: ShipmentStatus[] = ['PACKING','IN_TRANSIT','ARRIVED','RECEIVED','RETURNED'];
    const statusFilter = (value: string): Prisma.LocationWhereInput => value === 'NONE'
      ? { shipments: { none: {} } }
      : { shipments: { some: { status: value as ShipmentStatus }, none: { status: { in: priority.slice(0, priority.indexOf(value as ShipmentStatus)) } } } };
    const where: Prisma.LocationWhereInput = { ...base, ...(status ? statusFilter(status) : {}) };
    const keys = ['NONE', ...priority];
    const [data, total, counts] = await Promise.all([
      this.prisma.location.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ province: 'asc' }, { name: 'asc' }],
        include: {
          shipments: { orderBy: { createdAt: 'desc' }, include: { createdBy: { select: { id: true, name: true } } } },
          locationItems: {
            select: {
              id: true,
              name: true,
              qty: true,
              unit: true,
              masterItemId: true,
              supplyAllocations: {
                select: { id: true, qty: true, vendor: { select: { id: true, name: true, code: true } } },
              },
            },
            orderBy: { name: 'asc' },
          },
        },
      }),
      this.prisma.location.count({ where }),
      Promise.all(keys.map((key) => this.prisma.location.count({ where: { ...base, ...statusFilter(key) } }))),
    ]);
    return { ...paginate(data, total, page, limit), summary: { byStatus: Object.fromEntries(keys.map((key, i) => [key, counts[i]])) } };
  }


  // ──────────────────────────────────────────────────────────
  // SHIPMENTS
  // ──────────────────────────────────────────────────────────

  async findAllShipments(query: QueryShipmentDto) {
    const { page = 1, limit = 20, status, destinationLocationId } = query;
    const skip = (page - 1) * limit;

    const where = {
      ...(status ? { status } : {}),
      ...(destinationLocationId ? { destinationLocationId } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.logisticsShipment.findMany({
        where,
        select: SHIPMENT_SELECT,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.logisticsShipment.count({ where }),
    ]);

    return paginate(data, total, page, limit);
  }

  async findShipment(id: string) {
    const s = await this.prisma.logisticsShipment.findUnique({
      where: { id },
      select: SHIPMENT_SELECT,
    });
    if (!s) throw new NotFoundException('Pengiriman tidak ditemukan');
    return s;
  }

  private async syncPreparationStageFromShipments(locationId?: string) {
    if (!locationId || !this.prisma.locationStage || !this.prisma.locationItem) return;
    const [existingStage, locationItems, shipments] = await Promise.all([
      this.prisma.locationStage.findUnique({
        where: { locationId_phase: { locationId, phase: 'PERSIAPAN' } },
      }),
      this.prisma.locationItem.findMany({
        where: { locationId },
        select: { id: true, name: true, qty: true, masterItemId: true },
      }),
      this.prisma.logisticsShipment.findMany({
        where: { destinationLocationId: locationId, status: { not: 'RETURNED' } },
        select: { status: true, manifestItems: true },
      }),
    ]);

    // Jangan menimpa tahap PERSIAPAN yang sudah diselesaikan manual di lapangan
    if (existingStage?.status === StageStatus.COMPLETED) return;

    const totalNeededUnits = locationItems.reduce((sum, item) => sum + Math.max(0, item.qty), 0);
    const receivedShipments = shipments.filter((s) => s.status === 'RECEIVED');
    const activeShipments = shipments.filter((s) => ['PACKING', 'IN_TRANSIT', 'ARRIVED', 'RECEIVED'].includes(s.status));

    if (activeShipments.length === 0) return;

    // Hitung unit yang benar-benar sudah diterima (status RECEIVED) per kebutuhan lokasi
    let receivedUnits = 0;
    if (totalNeededUnits > 0) {
      const receivedByLocItem = new Map<string, number>();
      const byId = new Map(locationItems.map((i) => [i.id, i]));
      const byName = new Map(locationItems.map((i) => [i.name.trim().toLowerCase(), i]));

      for (const shp of receivedShipments) {
        const list = Array.isArray(shp.manifestItems) ? (shp.manifestItems as Array<Record<string, any>>) : [];
        for (const m of list) {
          const qty = Number(m.qty) || 0;
          if (qty <= 0) continue;
          const locItem =
            (m.locationItemId ? byId.get(String(m.locationItemId)) : undefined) ??
            byId.get(String(m.itemId)) ??
            (m.itemName ? byName.get(String(m.itemName).trim().toLowerCase()) : undefined);
          if (locItem) {
            receivedByLocItem.set(locItem.id, (receivedByLocItem.get(locItem.id) ?? 0) + qty);
          }
        }
      }
      for (const item of locationItems) {
        receivedUnits += Math.min(item.qty, receivedByLocItem.get(item.id) ?? 0);
      }
    }

    const computedPct =
      totalNeededUnits > 0
        ? Math.min(100, Math.round((receivedUnits / totalNeededUnits) * 100))
        : receivedShipments.length > 0
        ? 100
        : Math.max(existingStage?.progress ?? 0, 25);

    const nextProgress = Math.max(existingStage?.progress ?? 0, computedPct);
    const nextStatus =
      totalNeededUnits > 0 && receivedUnits >= totalNeededUnits
        ? StageStatus.COMPLETED
        : StageStatus.IN_PROGRESS;
    const now = new Date();

    await this.prisma.locationStage.upsert({
      where: { locationId_phase: { locationId, phase: 'PERSIAPAN' } },
      create: {
        locationId,
        phase: 'PERSIAPAN',
        status: nextStatus,
        progress: nextProgress,
        startedAt: now,
        completedAt: nextStatus === StageStatus.COMPLETED ? now : null,
      },
      update: {
        status: nextStatus,
        progress: nextProgress,
        startedAt: existingStage?.startedAt ?? now,
        ...(nextStatus === StageStatus.COMPLETED ? { completedAt: existingStage?.completedAt ?? now } : {}),
      },
    });
    await syncLocationStatusFromStages(this.prisma, locationId);
    this.events?.emitLocationUpdated?.(locationId, { stageSynced: 'PERSIAPAN', progress: nextProgress });
  }

  async createShipment(dto: CreateShipmentDto, createdById: string) {
    const dest = await this.prisma.location.findUnique({
      where: { id: dto.destinationLocationId },
      select: { id: true },
    });
    if (!dest) throw new NotFoundException('Titik lokasi tujuan tidak ditemukan');

    const shipmentNumber = `SHP-${Date.now()}-${randomUUID().slice(0, 8)}`;

    const created = await this.prisma.logisticsShipment.create({
      data: {
        shipmentNumber,
        originWarehouseId: dto.originWarehouseId,
        destinationLocationId: dto.destinationLocationId,
        createdById,
        manifestItems: dto.manifestItems as any,
        trackingNotes: dto.trackingNotes,
        status: 'PACKING',
      },
      select: SHIPMENT_SELECT,
    });
    await this.syncPreparationStageFromShipments(created.destinationLocationId);
    this.events.emitShipmentUpdated(created.id, created);
    return created;
  }

  async updateShipment(id: string, dto: UpdateShipmentDto) {
    const shipment = await this.findShipment(id);

    // Isi timestamp otomatis berdasarkan perubahan status
    const timestamps: Record<string, Date> = {};
    if (dto.status === 'IN_TRANSIT' && !shipment.shippedAt) timestamps.shippedAt = new Date();
    if (dto.status === 'ARRIVED' && !shipment.arrivedAt) timestamps.arrivedAt = new Date();
    if (dto.status === 'RECEIVED' && !shipment.receivedAt) timestamps.receivedAt = new Date();

    const updated = await this.prisma.logisticsShipment.update({
      where: { id },
      data: { ...dto, ...timestamps },
      select: SHIPMENT_SELECT,
    });
    if (dto.status && dto.status !== shipment.status) {
      await this.syncPreparationStageFromShipments(updated.destinationLocationId);
    }
    this.events.emitShipmentUpdated(id, updated);
    return updated;
  }

  async deleteShipment(id: string) {
    const shipment = await this.findShipment(id);
    await this.prisma.logisticsShipment.delete({ where: { id } });
    this.events.emitShipmentUpdated(id, null, shipment.destinationLocationId);
  }

  async getShipmentSummary(locationId?: string) {
    const groups = await this.prisma.logisticsShipment.groupBy({
      by: ['status'],
      where: locationId ? { destinationLocationId: locationId } : {},
      _count: { id: true },
    });
    const result: Record<string, number> = {
      packing: 0, inTransit: 0, arrived: 0, received: 0, returned: 0,
    };
    for (const g of groups) {
      const key = g.status.toLowerCase().replace('_', '');
      // Map: IN_TRANSIT → inTransit
      const mapped: Record<string, string> = {
        packing: 'packing',
        intransit: 'inTransit',
        arrived: 'arrived',
        received: 'received',
        returned: 'returned',
      };
      result[mapped[key] ?? key] = g._count.id;
    }
    return result;
  }

  // ──────────────────────────────────────────────────────────
  // INVENTORY ITEMS (master)
  // ──────────────────────────────────────────────────────────

  async findInventoryItems() {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1397313620)::text`;
      const masters = await tx.masterItem.findMany({ where: { isActive: true }, orderBy: { no: 'asc' } });
      const items = await tx.inventoryItem.findMany({ select: { id: true, masterItemId: true } });
      const byMaster = new Map(items.filter((item) => item.masterItemId).map((item) => [item.masterItemId, item.id]));
      const missing = masters.filter((master) => !byMaster.has(master.id));
      if (missing.length) await tx.inventoryItem.createMany({ data: missing.map((m) => ({
        masterItemId: m.id, code: `STD-${m.id}`, name: m.name, category: categoryFromItemName(m.name), standardQty: m.qty100,
        specifications: { unit: m.unit, qty100: m.qty100, qty200: m.qty200, qty300: m.qty300, qty400: m.qty400, qty500: m.qty500 },
      })), skipDuplicates: true });
      for (const m of masters) {
        const id = byMaster.get(m.id);
        if (id) await tx.inventoryItem.update({ where: { id }, data: {
          name: m.name, category: categoryFromItemName(m.name), standardQty: m.qty100,
          specifications: { unit: m.unit, qty100: m.qty100, qty200: m.qty200, qty300: m.qty300, qty400: m.qty400, qty500: m.qty500 },
        } });
      }
    });
    return this.prisma.inventoryItem.findMany({
      where: { OR: [{ masterItemId: null }, { masterItem: { isActive: true } }] }, orderBy: { code: 'asc' },
    });
  }

  async createInventoryItem(dto: CreateInventoryItemDto) {
    const existing = await this.prisma.inventoryItem.findUnique({
      where: { code: dto.code },
    });
    if (existing) throw new ConflictException('Kode item sudah digunakan');
    return this.prisma.inventoryItem.create({ data: dto });
  }

}
