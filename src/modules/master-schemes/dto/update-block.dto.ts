import { IsArray, IsUUID, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CellChangeDto {
  @ApiProperty({ format: 'uuid', description: 'Row containing the cell to change' })
  @IsUUID()
  rowId: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Cell ID — omit for slab row-level benefit changes' })
  @IsOptional()
  @IsUUID()
  cellId?: string;

  @ApiProperty({ description: 'Previous cell value (snapshot before this edit)' })
  prevValue: any;

  @ApiProperty({ description: 'New cell value to apply' })
  currValue: any;
}

export class UpdateBlockDto {
  @ApiProperty({ type: [CellChangeDto], description: 'List of cell-level changes to apply to this block' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CellChangeDto)
  changes: CellChangeDto[];
}
