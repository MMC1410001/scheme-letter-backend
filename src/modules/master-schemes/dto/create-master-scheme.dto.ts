import { IsArray, IsOptional, IsString, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateMasterSchemeDto {
  @ApiProperty({ example: '2026-04', description: 'Cycle month in YYYY-MM format' })
  @IsString()
  @Matches(/^\d{4}-\d{2}$/)
  cycleMonth: string;

  @ApiProperty({ example: 'current-user' })
  @IsString()
  createdBy: string;

  @ApiPropertyOptional({ description: 'Frontend section array to persist as master blocks' })
  @IsOptional()
  @IsArray()
  blocks?: any[];

  @ApiPropertyOptional({ example: 'April UP Central Scheme' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'tpl-march-up-central' })
  @IsOptional()
  @IsString()
  templateId?: string;

  @ApiPropertyOptional({ description: 'Selected region IDs for this master scheme' })
  @IsOptional()
  @IsArray()
  geographyScope?: string[];
}

export class UpdateFrontendBlocksDto {
  @ApiProperty({ description: 'Frontend section array to persist as master blocks' })
  @IsArray()
  blocks: any[];

  @ApiPropertyOptional({ example: 'April UP Central Scheme' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'tpl-march-up-central' })
  @IsOptional()
  @IsString()
  templateId?: string;

  @ApiPropertyOptional({ description: 'Selected region IDs for this master scheme' })
  @IsOptional()
  @IsArray()
  geographyScope?: string[];

  @ApiPropertyOptional({ description: 'Geography region UUID when saving in regional scope — new blocks are tagged to this region only' })
  @IsOptional()
  @IsString()
  regionId?: string;

  @ApiPropertyOptional({ description: 'Regional scheme UUID when saving in regional scope' })
  @IsOptional()
  @IsString()
  regionalSchemeId?: string;
}

export class EnsureMasterRegionsDto {
  @ApiProperty({ description: 'Region IDs to create regional schemes for' })
  @IsArray()
  regionIds: string[];

  @ApiPropertyOptional({ example: 'current-user' })
  @IsOptional()
  @IsString()
  createdBy?: string;
}

export class FrontendRowTargetDto {
  @ApiProperty({ description: 'Frontend section id' })
  @IsString()
  sectionId: string;

  @ApiProperty({ description: 'Block id inside the frontend section' })
  @IsString()
  blockId: string;

  @ApiPropertyOptional({ description: 'Child table id for horizontal-row blocks' })
  @IsOptional()
  @IsString()
  childId?: string;

  @ApiPropertyOptional({ description: 'Geography region UUID when mutating a row from regional scope' })
  @IsOptional()
  @IsString()
  regionId?: string;
}

export class AddFrontendRowDto extends FrontendRowTargetDto {
  @ApiProperty({ description: 'Row payload to insert' })
  row: any;
}

export class UpdateFrontendRowDto extends FrontendRowTargetDto {
  @ApiProperty({ description: 'Existing row id' })
  @IsString()
  rowId: string;

  @ApiProperty({ description: 'Replacement row payload' })
  row: any;
}

export class DeleteFrontendRowDto extends FrontendRowTargetDto {
  @ApiProperty({ description: 'Existing row id' })
  @IsString()
  rowId: string;
}
