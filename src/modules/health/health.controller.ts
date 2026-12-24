import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('db')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Check PostgreSQL connectivity' })
  @ApiOkResponse({ description: 'Database health details' })
  checkDb() {
    return this.healthService.checkDb();
  }
}
