import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { LetterTemplatesService } from './letter-templates.service';
import {
  CloneLetterTemplateDto,
  RenameLetterTemplateDto,
  SaveLetterTemplateDto,
} from './dto/letter-template.dto';

@ApiTags('letter-templates')
@Controller('letter-templates')
export class LetterTemplatesController {
  constructor(private readonly service: LetterTemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'List active letter templates' })
  @ApiOkResponse({ description: 'Array of letter template records' })
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Fetch a letter template by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Letter template record' })
  findById(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create or save a letter template' })
  @ApiBody({ type: SaveLetterTemplateDto })
  @ApiCreatedResponse({ description: 'Created or updated letter template' })
  save(@Body() dto: SaveLetterTemplateDto) {
    return this.service.save(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Save edits to a letter template' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: SaveLetterTemplateDto })
  @ApiOkResponse({ description: 'Updated letter template' })
  update(@Param('id') id: string, @Body() dto: SaveLetterTemplateDto) {
    return this.service.save({ ...dto, id });
  }

  @Patch(':id/rename')
  @ApiOperation({ summary: 'Rename a letter template' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RenameLetterTemplateDto })
  @ApiOkResponse({ description: 'Renamed letter template' })
  rename(@Param('id') id: string, @Body() dto: RenameLetterTemplateDto) {
    return this.service.rename(id, dto);
  }

  @Post(':id/clone')
  @ApiOperation({ summary: 'Clone a letter template' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: CloneLetterTemplateDto })
  @ApiCreatedResponse({ description: 'Cloned letter template' })
  clone(@Param('id') id: string, @Body() dto: CloneLetterTemplateDto) {
    return this.service.clone(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Deactivate a letter template' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Template deactivated' })
  delete(@Param('id') id: string) {
    return this.service.delete(id);
  }
}
