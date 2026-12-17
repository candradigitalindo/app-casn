import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ok } from '../../common/dto/api-response.dto';
import { summarizeInstallation } from '../../common/utils/installation-progress.util';

@Injectable()
export class InstallationsService {
  constructor(private prisma: PrismaService) {}

  async getSummary(locationId?: string) {
    // Akumulasi dihitung dari persentase instalasi barang di lokasi
    // (LocationItem.installationPct) — sumber tunggal halaman Instalasi & Laporan.
    const locations = await this.prisma.location.findMany({
      where: locationId ? { id: locationId } : {},
      select: {
        id: true,
        name: true,
        province: true,
        status: true,
        locationItems: { select: { installationPct: true } },
      },
    });

    const summary = locations.map((loc) => {
      const { completed, total, average } = summarizeInstallation(loc.locationItems);

      return {
        locationId: loc.id,
        locationName: loc.name,
        province: loc.province,
        status: loc.status,
        completedMilestones: completed,
        totalMilestones: total,
        averagePercentage: average,
      };
    });

    return ok(summary);
  }

  async getDelayAlerts(locationId?: string) {
    const locations = await this.prisma.location.findMany({
      where: { ...(locationId ? { id: locationId } : {}), status: { notIn: ['READY', 'CLOSED'] } },
      select: {
        id: true,
        name: true,
        province: true,
        startDate: true,
        status: true,
        locationItems: { select: { installationPct: true } },
      },
    });

    const now = new Date();
    const alerts = locations
      .filter((loc) => {
        if (!loc.startDate) return false;
        const avgPct = summarizeInstallation(loc.locationItems).average;
        const daysSinceStart = (now.getTime() - loc.startDate.getTime()) / 86_400_000;
        return daysSinceStart > 1 && avgPct < 20;
      })
      .map((loc) => ({
        locationId: loc.id,
        locationName: loc.name,
        province: loc.province,
        status: loc.status,
        daysBehind: Math.floor((now.getTime() - loc.startDate!.getTime()) / 86_400_000),
      }));

    return ok(alerts);
  }
}
