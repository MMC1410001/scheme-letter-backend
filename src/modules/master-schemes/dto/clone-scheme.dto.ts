import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CloneSchemeDto {
  @ApiProperty({ example: '2024-02', description: 'Target cycle month (YYYY-MM)' })
  @IsString()
  @IsNotEmpty()
  cycleMonth: string;

  @ApiProperty({ example: 'user@example.com', description: 'Identity of the user performing the clone' })
  @IsString()
  @IsNotEmpty()
  createdBy: string;
}
