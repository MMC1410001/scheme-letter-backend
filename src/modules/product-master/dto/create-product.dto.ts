import { IsString, IsNotEmpty, IsUUID, IsOptional, Matches, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateProductDto {
  @ApiProperty({ example: 'One Pure Legend' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ format: 'uuid', description: 'ID of the parent product category' })
  @IsUUID()
  categoryId: string;

  @ApiPropertyOptional({
    example: 'BOPLL001',
    description: 'SKU code — first 6 characters are treated as the product code',
  })
  @IsOptional()
  @IsString()
  @MinLength(6)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'sku must be alphanumeric (hyphens and underscores allowed)' })
  sku?: string;
}

export class UpdateSkuDto {
  @ApiProperty({
    example: 'BOPLL001',
    description: 'SKU code — first 6 characters are treated as the product code',
  })
  @IsString()
  @MinLength(6)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'sku must be alphanumeric (hyphens and underscores allowed)' })
  sku: string;
}
