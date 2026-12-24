import {
  Controller, Get, Post, Patch, Delete, Body, Param, ParseUUIDPipe,
} from '@nestjs/common';
import { BlockDefinitionsService } from './block-definitions.service';
import { CreateBlockDefinitionDto } from './dto/create-block-definition.dto';
import { UpdateBlockDefinitionDto } from './dto/update-block-definition.dto';

@Controller('block-definitions')
export class BlockDefinitionsController {
  constructor(private readonly blockDefinitionsService: BlockDefinitionsService) {}

  @Get()
  findAll() {
    return this.blockDefinitionsService.findAll();
  }

  @Get(':blockType')
  findByType(@Param('blockType') blockType: string) {
    return this.blockDefinitionsService.findByType(blockType);
  }

  @Post()
  create(@Body() dto: CreateBlockDefinitionDto) {
    return this.blockDefinitionsService.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBlockDefinitionDto,
  ) {
    return this.blockDefinitionsService.update(id, dto);
  }

  @Delete(':id')
  deactivate(@Param('id', ParseUUIDPipe) id: string) {
    return this.blockDefinitionsService.deactivate(id);
  }
}
