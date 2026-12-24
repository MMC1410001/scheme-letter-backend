import { IsString, IsNotEmpty, IsOptional, IsObject } from 'class-validator';

export class CreateBlockDefinitionDto {
  @IsString()
  @IsNotEmpty()
  blockType: string;

  @IsString()
  @IsNotEmpty()
  label: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsObject()
  schemaConfig: any;
}
