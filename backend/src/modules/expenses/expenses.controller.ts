import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ok } from '../../common/dto/api-response.dto';
import { sendXlsx } from '../../common/utils/xlsx.util';
import { ExpensesService } from './expenses.service';
import {
  CreateExpenseDto,
  QueryExpenseDto,
  UpdateExpenseDto,
} from './expenses.dto';

// Data keuangan internal penyedia: tidak dibuka untuk peran pengawasan instansi.
// Koordinator dibatasi ke lokasinya oleh LocationScopeGuard.
@ApiTags('Expenses')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.LOGISTICS, UserRole.COORDINATOR)
@Controller('v1/expenses')
export class ExpensesController {
  constructor(private service: ExpensesService) {}

  // Anggaran RAB mengikuti akses modul pengadaan.
  private withBudget(user: any) {
    return (
      !user.locationId &&
      (user.role === UserRole.SUPER_ADMIN || user.role === UserRole.LOGISTICS)
    );
  }

  @Get()
  list(@Query() query: QueryExpenseDto) {
    return this.service.list(query);
  }

  @Get('summary')
  async summary(
    @Query('locationId') locationId: string,
    @CurrentUser() user: any,
  ) {
    if (!locationId) throw new BadRequestException('Pilih lokasi terlebih dahulu');
    return ok(await this.service.summary(locationId, this.withBudget(user)));
  }

  @Get('export')
  async export(
    @Query() query: QueryExpenseDto,
    @CurrentUser() user: any,
    @Res() res: Response,
  ) {
    const sheets = await this.service.exportSheets(query, this.withBudget(user));
    sendXlsx(
      res,
      `Pengeluaran-${new Date().toISOString().slice(0, 10)}.xlsx`,
      sheets,
    );
  }

  @Post()
  async create(@Body() dto: CreateExpenseDto, @CurrentUser() user: any) {
    return ok(await this.service.create(dto, user.id), 'Pengeluaran dicatat');
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateExpenseDto) {
    return ok(await this.service.update(id, dto), 'Pengeluaran diperbarui');
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.service.remove(id);
    return ok(null, 'Pengeluaran dihapus');
  }
}
