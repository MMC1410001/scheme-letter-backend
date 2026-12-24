import { IsString, IsNotEmpty, IsInt, Min, Max, IsDateString } from 'class-validator';

export class CreateCycleDto {
  @IsString()
  @IsNotEmpty()
  cycleMonth: string; // 'YYYY-MM'

  @IsInt()
  @Min(1)
  @Max(12)
  month: number;

  @IsInt()
  @Min(2024)
  year: number;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;
}
