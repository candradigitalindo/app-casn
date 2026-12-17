import {
  Controller, Get, Post, Patch, Delete,
  Param, Query, Body, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { LocationsService } from './locations.service';
import { CreateLocationDto } from './dto/create-location.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import { QueryLocationDto } from './dto/query-location.dto';
import {
  CreateLocationItemDto,
  UpdateLocationItemDto,
  UpdateCapacityDto,
  SeedStandardItemsDto,
} from './dto/location-item.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ok } from '../../common/dto/api-response.dto';

@ApiTags('Locations')
@ApiBearerAuth()
@Controller('v1/locations')
export class LocationsController {
  constructor(private svc: LocationsService) {}

  // ── LIST & DETAIL ──────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'Daftar semua lokasi dengan filter' })
  findAll(
    @Query() query: QueryLocationDto,
    @CurrentUser() user?: { role?: UserRole; locationId?: string | null },
  ) {
    return this.svc.findAll(query, user);
  }

  @Get('options')
  @ApiOperation({ summary: 'Daftar ringkas titik lokasi untuk dropdown dan filter' })
  async findOptions(@Query('locationId') locationId?: string) {
    const data = await this.svc.findOptions(locationId);
    return ok(data);
  }

  @Get('stats/summary')
  @ApiOperation({ summary: 'Statistik nasional untuk dashboard' })
  async getStatsSummary(
    @Query('locationId') locationId?: string,
    @CurrentUser() user?: { role?: UserRole; locationId?: string | null },
  ) {
    const effectiveLocationId = user?.locationId || locationId;
    const data = await this.svc.getStatsSummary(effectiveLocationId, user);
    return ok(data);
  }

  @Get('stats/province')
  @ApiOperation({ summary: 'Statistik per provinsi' })
  async getStatsProvince(@Query('locationId') locationId?: string) {
    const data = await this.svc.getStatsProvince(locationId);
    return ok(data);
  }

  @Get('geo/boundaries')
  @ApiOperation({ summary: 'GeoJSON batas provinsi untuk peta' })
  getGeoBoundaries() {
    return ok(this.svc.getGeoBoundaries());
  }

  @Get('items/all')
  @ApiOperation({ summary: 'Semua item barang di seluruh lokasi' })
  async getAllItems(@Query('locationId') locationId?: string) {
    const data = await this.svc.getAllItems(locationId);
    return ok(data);
  }

  @Get('items/master')
  @ApiOperation({ summary: 'Master data 38 item standar instansi penyelenggara (kuantitas per tier kapasitas)' })
  async getMasterItems() {
    const data = await this.svc.getMasterItems();
    return ok(data);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detail satu lokasi' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user?: { role?: UserRole; locationId?: string | null },
  ) {
    const data = await this.svc.findOne(id, user);
    return ok(data);
  }

  @Get(':id/items')
  @ApiOperation({ summary: 'Daftar barang di satu lokasi' })
  async getItems(@Param('id') id: string) {
    const data = await this.svc.getItems(id);
    return ok(data);
  }

  // ── CREATE / UPDATE / DELETE ───────────────────────────────

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.LOGISTICS)
  @ApiOperation({ summary: 'Buat lokasi baru' })
  async create(@Body() dto: CreateLocationDto) {
    const data = await this.svc.create(dto);
    return ok(data, 'Lokasi berhasil dibuat');
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.LOGISTICS, UserRole.COORDINATOR)
  @ApiOperation({ summary: 'Update data lokasi' })
  async update(@Param('id') id: string, @Body() dto: UpdateLocationDto) {
    const data = await this.svc.update(id, dto);
    return ok(data, 'Lokasi berhasil diperbarui');
  }

  @Patch(':id/capacity')
  @Roles(UserRole.SUPER_ADMIN, UserRole.LOGISTICS, UserRole.COORDINATOR)
  @ApiOperation({ summary: 'Update kapasitas lokasi' })
  async updateCapacity(@Param('id') id: string, @Body() dto: UpdateCapacityDto) {
    const data = await this.svc.updateCapacity(id, dto);
    return ok(data, 'Kapasitas berhasil diperbarui');
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hapus lokasi (Super Admin)' })
  async remove(@Param('id') id: string) {
    await this.svc.remove(id);
    return ok(null, 'Lokasi berhasil dihapus');
  }

  // ── ITEMS ──────────────────────────────────────────────────

  @Post(':id/items')
  @Roles(UserRole.SUPER_ADMIN, UserRole.LOGISTICS, UserRole.COORDINATOR)
  @ApiOperation({ summary: 'Tambah barang ke lokasi' })
  async createItem(
    @Param('id') id: string,
    @Body() dto: CreateLocationItemDto,
  ) {
    const data = await this.svc.createItem(id, dto);
    return ok(data, 'Barang berhasil ditambahkan');
  }

  @Post(':id/items/seed-standard')
  @Roles(UserRole.SUPER_ADMIN, UserRole.LOGISTICS)
  @ApiOperation({ summary: 'Seed item standar berdasarkan kapasitas' })
  async seedStandardItems(@Param('id') id: string, @Body() body: SeedStandardItemsDto) {
    const data = await this.svc.seedStandardItems(id, body.capacity);
    return ok(data, `${data.length} item standar berhasil dibuat`);
  }

  @Patch(':id/items/:itemId')
  // Tenaga teknis lapangan meng-update persentase instalasi item dari halaman Instalasi.
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.LOGISTICS,
    UserRole.COORDINATOR,
    UserRole.TECHNICAL_IT,
    UserRole.TECHNICAL_ELECTRICAL,
    UserRole.TECHNICAL_SARPRAS,
  )
  @ApiOperation({ summary: 'Update barang di lokasi' })
  async updateItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateLocationItemDto,
  ) {
    const data = await this.svc.updateItem(id, itemId, dto);
    return ok(data, 'Barang berhasil diperbarui');
  }

  @Delete(':id/items/:itemId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.LOGISTICS, UserRole.COORDINATOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hapus barang dari lokasi' })
  async deleteItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    await this.svc.deleteItem(id, itemId);
    return ok(null, 'Barang berhasil dihapus');
  }
}
