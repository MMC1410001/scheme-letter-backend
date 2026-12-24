import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString } from 'class-validator';

export class FrontendDeltaFieldDto {
  @ApiProperty()
  @IsString()
  field: string;

  @ApiProperty()
  @IsString()
  from: string;

  @ApiProperty()
  @IsString()
  to: string;
}

export class FrontendDeltaItemDto {
  @ApiProperty({ enum: ['added', 'removed', 'modified', 'new'] })
  @IsString()
  kind: 'added' | 'removed' | 'modified' | 'new';

  @ApiProperty()
  @IsString()
  label: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  scope: string[];

  @ApiPropertyOptional({ type: [FrontendDeltaFieldDto] })
  @IsOptional()
  @IsArray()
  fields?: FrontendDeltaFieldDto[];

  @ApiProperty()
  @IsString()
  sectionTitle: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  changedBy?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  changedAt?: string;

  @ApiPropertyOptional({ enum: ['regional', 'master_propagated'] })
  @IsOptional()
  @IsString()
  changeSource?: 'regional' | 'master_propagated';
}

export class SaveFrontendDeltaDto {
  @ApiPropertyOptional({
    description: 'Regional scheme UUID when saving a regional Live Delta panel',
  })
  @IsOptional()
  @IsString()
  regionalSchemeId?: string;

  @ApiPropertyOptional({ example: 'maker' })
  @IsOptional()
  @IsString()
  changedBy?: string;

  @ApiProperty({ type: [FrontendDeltaItemDto] })
  @IsArray()
  items: FrontendDeltaItemDto[];
}
