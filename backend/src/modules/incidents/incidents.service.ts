import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ok, paginate } from '../../common/dto/api-response.dto';
import { CreateTicketDto, AssignTicketDto, UpdateStatusDto, AddNoteDto, EscalateDto, TicketQueryDto } from './incidents.dto';
import { TicketSeverity, TicketStatus } from '@prisma/client';
import { EventsGateway } from '../events/events.gateway';

const SLA_MINUTES: Record<TicketSeverity, number> = {
  CRITICAL: 30,
  HIGH: 60,
  MEDIUM: 120,
  LOW: 240,
};

@Injectable()
export class IncidentsService {
  constructor(private prisma: PrismaService, private events: EventsGateway) {}

  async findAll(query: TicketQueryDto) {
    const { page, limit, skip, locationId, status, severity, search, sort } = query;

    const where: any = {};
    if (locationId) where.locationId = locationId;
    if (status) where.status = status;
    if (severity) where.severity = severity;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { ticketNumber: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { reporterName: { contains: search, mode: 'insensitive' } },
        { location: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [data, total, statuses, severities] = await Promise.all([
      this.prisma.incidentTicket.findMany({
        where,
        skip,
        take: limit,
        orderBy: sort === 'latest' ? [{ createdAt: 'desc' }] : [{ severity: 'desc' }, { createdAt: 'desc' }],
        include: { location: { select: { name: true, city: true } }, assignee: { select: { id: true, name: true } } },
      }),
      this.prisma.incidentTicket.count({ where }),
      this.prisma.incidentTicket.groupBy({ by: ['status'], where: { ...where, status: undefined }, _count: true }),
      this.prisma.incidentTicket.groupBy({ by: ['severity'], where: { ...where, status: undefined, severity: undefined }, _count: true }),
    ]);

    return { ...paginate(data, total, page ?? 1, limit ?? 20), summary: { total: statuses.reduce((n, row) => n + row._count, 0), byStatus: Object.fromEntries(statuses.map((row) => [row.status, row._count])), bySeverity: Object.fromEntries(severities.map((row) => [row.severity, row._count])) } };
  }

  async findOne(id: string) {
    const ticket = await this.prisma.incidentTicket.findUnique({
      where: { id },
      include: {
        location: { select: { name: true, city: true } },
        reporter: { select: { id: true, name: true } },
        assignee: { select: { id: true, name: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Tiket tidak ditemukan');
    return ok(ticket);
  }

  async create(dto: CreateTicketDto, userId: string, reporterName: string) {
    const ticketNumber = `TKT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const slaMinutes = SLA_MINUTES[dto.severity];
    const slaExpiresAt = new Date(Date.now() + slaMinutes * 60_000);

    const ticket = await this.prisma.incidentTicket.create({
      data: {
        ticketNumber,
        locationId: dto.locationId,
        reportedBy: userId,
        reporterName,
        severity: dto.severity,
        category: dto.category,
        title: dto.title,
        description: dto.description,
        photos: dto.photos ?? [],
        slaMinutes,
        slaExpiresAt,
      },
    });
    this.events.emitTicketCreated(ticket);
    return ok(ticket, 'Tiket berhasil dibuat');
  }

  async assign(id: string, dto: AssignTicketDto) {
    const ticket = await this.prisma.incidentTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Tiket tidak ditemukan');

    const updated = await this.prisma.incidentTicket.update({
      where: { id },
      data: { assignedTo: dto.assignedTo, status: TicketStatus.ASSIGNED, resolvedAt: null },
    });
    this.events.emitTicketUpdated(id, updated.status, updated);
    return ok(updated, 'Tiket berhasil di-assign');
  }

  async updateStatus(id: string, dto: UpdateStatusDto) {
    const ticket = await this.prisma.incidentTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Tiket tidak ditemukan');

    const data: any = {};
    if (dto.status) data.status = dto.status;
    if (dto.resolutionNote !== undefined) data.resolutionNote = dto.resolutionNote;
    if (dto.status === TicketStatus.RESOLVED || dto.status === TicketStatus.CLOSED) {
      data.resolvedAt = ticket.resolvedAt ?? new Date();
    } else if (dto.status) {
      data.resolvedAt = null;
    }

    const updated = await this.prisma.incidentTicket.update({ where: { id }, data });
    this.events.emitTicketUpdated(id, updated.status, updated);
    return ok(updated, 'Status tiket diperbarui');
  }

  async getOverdue(locationId?: string) {
    const tickets = await this.prisma.incidentTicket.findMany({
      where: {
        ...(locationId ? { locationId } : {}),
          slaExpiresAt: { lt: new Date() },
        status: { notIn: [TicketStatus.RESOLVED, TicketStatus.CLOSED] },
      },
      orderBy: { slaExpiresAt: 'asc' },
      include: { location: { select: { name: true } } },
    });
    return ok(tickets);
  }

  async getSLAStats(locationId?: string) {
    const now = new Date();
    const warn15 = new Date(now.getTime() + 15 * 60_000);

    const [overdue, critical, warning] = await Promise.all([
      this.prisma.incidentTicket.count({
        where: {
          ...(locationId ? { locationId } : {}),
          slaExpiresAt: { lt: now },
          status: { notIn: [TicketStatus.RESOLVED, TicketStatus.CLOSED] },
        },
      }),
      this.prisma.incidentTicket.count({
        where: { ...(locationId ? { locationId } : {}), severity: TicketSeverity.CRITICAL, status: { notIn: [TicketStatus.RESOLVED, TicketStatus.CLOSED] } },
      }),
      this.prisma.incidentTicket.count({
        where: {
          ...(locationId ? { locationId } : {}),
          slaExpiresAt: { gte: now, lte: warn15 },
          status: { notIn: [TicketStatus.RESOLVED, TicketStatus.CLOSED] },
        },
      }),
    ]);

    return ok({ overdue, critical, warning });
  }

  async addNote(id: string, dto: AddNoteDto) {
    const ticket = await this.prisma.incidentTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Tiket tidak ditemukan');
    // Notes disimpan di resolutionNote sebagai appended text (simple implementation)
    const existing = ticket.resolutionNote ?? '';
    const updated = await this.prisma.incidentTicket.update({
      where: { id },
      data: { resolutionNote: existing ? `${existing}\n---\n${dto.note}` : dto.note },
    });
    return ok(updated, 'Catatan ditambahkan');
  }

  // Interim: foto disimpan sebagai data URL di kolom JSON photos.
  // Saat MinIO terpasang, ganti dengan upload ke object storage.
  async addPhoto(id: string, file: Express.Multer.File) {
    const ticket = await this.prisma.incidentTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Tiket tidak ditemukan');

    const url = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const photos = [...(((ticket.photos as any[]) ?? [])), url];

    await this.prisma.incidentTicket.update({ where: { id }, data: { photos } });
    return ok({ url }, 'Foto berhasil diunggah');
  }

  async escalate(id: string, dto: EscalateDto) {
    const ticket = await this.prisma.incidentTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Tiket tidak ditemukan');
    const updated = await this.prisma.incidentTicket.update({
      where: { id },
      data: {
        status: TicketStatus.ESCALATED,
        resolutionNote: [ticket.resolutionNote, `[ESKALASI] ${dto.reason}`].filter(Boolean).join('\n---\n'),
        resolvedAt: null,
      },
    });
    this.events.emitTicketUpdated(id, updated.status, updated);
    return ok(updated, 'Tiket berhasil dieskalasi');
  }

  async remove(id: string) {
    const ticket = await this.prisma.incidentTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Tiket tidak ditemukan');

    await this.prisma.incidentTicket.delete({ where: { id } });
    return ok(null, 'Tiket berhasil dihapus');
  }
}
