import {
  Controller, Get, Post, Body, Param, ParseUUIDPipe,
} from '@nestjs/common';
import { SchemeCyclesService } from './scheme-cycles.service';
import { CreateCycleDto } from './dto/create-cycle.dto';

@Controller('scheme-cycles')
export class SchemeCyclesController {
  constructor(private readonly schemeCyclesService: SchemeCyclesService) {}

  @Get()
  findAll() {
    return this.schemeCyclesService.findAll();
  }

  @Get(':id')
  findById(@Param('id', ParseUUIDPipe) id: string) {
    return this.schemeCyclesService.findById(id);
  }

  @Post()
  create(@Body() dto: CreateCycleDto) {
    return this.schemeCyclesService.create(dto);
  }

  @Post(':id/finalise')
  finalise(@Param('id', ParseUUIDPipe) id: string) {
    return this.schemeCyclesService.finalise(id);
  }
}
