import { IsArray, IsString, IsUUID, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class OverrideOperationDto {
  @ApiProperty({
    example: 'CELL_CHANGED',
    enum: [
      'CELL_CHANGED', 'ROW_ADDED', 'ROW_REMOVED',
      'BLOCK_ADDED', 'BLOCK_REMOVED', 'BLOCK_REORDERED',
      'BLOCK_REGIONS_CHANGED', 'ROW_REGIONS_CHANGED',
    ],
  })
  @IsString()
  operation: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  blockId: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  rowId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  colId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  cellId?: string;

  @ApiPropertyOptional({ description: 'Value before the change (for audit trail)' })
  prevValue?: any;

  @ApiPropertyOptional({ description: 'New value to store' })
  currValue?: any;

  @ApiPropertyOptional({ description: 'Who made this change' })
  @IsString()
  @IsOptional()
  changedBy?: string;

  @ApiPropertyOptional({ description: 'When this change was made (ISO timestamp)' })
  @IsString()
  @IsOptional()
  changedAt?: string;
}

export class UpsertOverridesDto {
  @ApiProperty({ type: [OverrideOperationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OverrideOperationDto)
  operations: OverrideOperationDto[];

  @ApiPropertyOptional({ description: 'Who made these changes (applies to all operations in batch)', default: 'maker' })
  @IsString()
  @IsOptional()
  changedBy?: string;
}
