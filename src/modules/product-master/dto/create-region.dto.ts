import { IsIn, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateRegionDto {
  @ApiProperty({ example: 'Mumbai' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ example: 'MUMBAI', description: 'Unique region code. Defaults from name if omitted.' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiProperty({ enum: ['zone', 'region', 'depot'], example: 'region' })
  @IsIn(['zone', 'region', 'depot'])
  level: 'zone' | 'region' | 'depot';

  @ApiPropertyOptional({ example: 'zone-uuid', description: 'Zone parent for regions, region parent for depots.' })
  @IsOptional()
  @IsString()
  parentId?: string;

  @ApiProperty({ example: 'user@example.com', description: 'User creating this record.' })
  @IsString()
  createdBy: string;
}
