import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateRegionDto {
  @ApiPropertyOptional({ example: 'Mumbai North' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'MUMBAI_NORTH', description: 'Unique region code. Auto-normalized to UPPER_SNAKE_CASE.' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({ example: 'user@example.com', description: 'User performing this update.' })
  @IsOptional()
  @IsString()
  updatedBy?: string;
}
