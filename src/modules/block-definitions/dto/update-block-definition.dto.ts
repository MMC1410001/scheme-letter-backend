import { IsObject } from 'class-validator';

export class UpdateBlockDefinitionDto {
  @IsObject()
  schemaConfig: any;
}
