import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { InstallationsService } from './installations.service';

// Progres instalasi dikelola tunggal melalui LocationItem.installationPct
// (PATCH /v1/locations/:id/items/:itemId) yang otomatis menyinkronkan
// LocationStage(INSTALASI). Endpoint ringkasan & alert keterlambatan dilayani di sini.
@ApiTags('Installations')
@ApiBearerAuth()
@Controller('v1/installations')
export class InstallationsController {
  constructor(private readonly service: InstallationsService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Ringkasan progres instalasi berbasis LocationItem per lokasi' })
  getSummary(@Query('locationId') locationId?: string) {
    return this.service.getSummary(locationId);
  }

  @Get('alerts/delays')
  @ApiOperation({ summary: 'Daftar titik lokasi dengan keterlambatan instalasi' })
  getDelayAlerts(@Query('locationId') locationId?: string) {
    return this.service.getDelayAlerts(locationId);
  }
}
