import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { CostCategory } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateExpenseDto {
  @ApiProperty() @IsUUID() locationId: string;
  @ApiProperty({ enum: CostCategory }) @IsEnum(CostCategory) category: CostCategory;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(200) description: string;
  @ApiProperty({ example: 750000 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999999999999.99)
  amount: number;
  @ApiProperty({ example: '2026-11-18' })
  @IsDateString({ strict: true }) @Matches(CALENDAR_DATE)
  expenseDate: string;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  vendorId?: string | null;
  // Bukti berupa berkas unggahan aplikasi; aksesnya diperiksa FileAccessInterceptor.
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_, v) => v !== null)
  @Matches(/^\/uploads\/[^/?#]+$/)
  receiptUrl?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((_, v) => v !== null)
  @IsString() @MaxLength(500)
  notes?: string | null;
}

export class UpdateExpenseDto extends PartialType(CreateExpenseDto) {}

export class QueryExpenseDto extends PaginationDto {
  @IsOptional() @IsUUID() locationId?: string;
  @IsOptional() @IsEnum(CostCategory) category?: CostCategory;
  @IsOptional() @IsDateString({ strict: true }) @Matches(CALENDAR_DATE) from?: string;
  @IsOptional() @IsDateString({ strict: true }) @Matches(CALENDAR_DATE) to?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}
