import { IsArray, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SaveLetterTemplateDto {
  @ApiPropertyOptional({ description: 'Existing frontend template ID or backend UUID' })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({ example: 'April Scheme Letter Template' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ example: 'Reusable scheme letter layout' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Frontend ComponentInstance section array' })
  @IsArray()
  sections: any[];

  @ApiPropertyOptional({ example: 'current-user' })
  @IsOptional()
  @IsString()
  createdBy?: string;
}

export class RenameLetterTemplateDto {
  @ApiProperty({ example: 'Renamed Letter Template' })
  @IsString()
  name: string;
}

export class CloneLetterTemplateDto {
  @ApiPropertyOptional({ example: 'Template Copy' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'current-user' })
  @IsOptional()
  @IsString()
  createdBy?: string;
}
