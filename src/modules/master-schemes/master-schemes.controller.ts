import { Controller, Post, Get, Patch, Param, Body, Delete, Query, Header, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiParam, ApiBody, ApiOkResponse, ApiCreatedResponse, ApiQuery,
} from '@nestjs/swagger';
import { MasterSchemesService } from './master-schemes.service';
import { CloneSchemeDto } from './dto/clone-scheme.dto';
import {
  CreateMasterSchemeDto,
  AddFrontendRowDto,
  DeleteFrontendRowDto,
  EnsureMasterRegionsDto,
  UpdateFrontendBlocksDto,
  UpdateFrontendRowDto,
} from './dto/create-master-scheme.dto';
import { SaveFrontendDeltaDto } from './dto/save-frontend-delta.dto';
import { UpdateBlockDto } from './dto/update-block.dto';

@ApiTags('master-schemes')
@Controller('master-schemes')
export class MasterSchemesController {
  constructor(private readonly service: MasterSchemesService) {}

  @Get()
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  @Header('Pragma', 'no-cache')
  @Header('Expires', '0')
  @ApiOperation({ summary: 'List all master schemes' })
  @ApiOkResponse({ description: 'Array of master scheme records' })
  findAll() {
    return this.service.findAll();
  }

  @Post()
  @ApiOperation({ summary: 'Create a master scheme for a cycle month' })
  @ApiBody({ type: CreateMasterSchemeDto })
  @ApiCreatedResponse({ description: 'New master scheme with snapshot frozen' })
  create(@Body() dto: CreateMasterSchemeDto) {
    return this.service.create(dto);
  }

  @Post('clone/:sourceId')
  @ApiOperation({ summary: 'Clone a master scheme into a new cycle month' })
  @ApiParam({ name: 'sourceId', format: 'uuid', description: 'ID of the master scheme to clone from' })
  @ApiBody({ type: CloneSchemeDto })
  @ApiCreatedResponse({ description: 'New master scheme created from the clone, with snapshot frozen' })
  clone(@Param('sourceId') sourceId: string, @Body() dto: CloneSchemeDto) {
    return this.service.clone(sourceId, dto);
  }

  @Get(':id/frontend-view')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  @Header('Pragma', 'no-cache')
  @Header('Expires', '0')
  @ApiOperation({ summary: 'Fetch frontend editor sections for master, single-region, or multi-region view' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiQuery({
    name: 'regionId',
    required: false,
    description:
      'One or more region UUIDs or codes, comma-separated. ' +
      'Single value → regional scheme document view. ' +
      'Multiple values → multi-region filtered view (no document created).',
  })
  @ApiOkResponse({ description: '{ scheme, scope, regionId(s), sections }' })
  findFrontendView(@Param('id') id: string, @Query('regionId') regionId?: string) {
    const regionIds = regionId
      ? regionId.split(',').map((r) => r.trim()).filter(Boolean)
      : undefined;
    return this.service.findFrontendView(id, regionIds);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  @Header('Pragma', 'no-cache')
  @Header('Expires', '0')
  @ApiOperation({ summary: 'Fetch a master scheme by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Master scheme record including JSONB blocks array' })
  findById(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Patch(':id/frontend-blocks')
  @ApiOperation({ summary: 'Persist the current frontend editor section array as master blocks' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateFrontendBlocksDto })
  @ApiOkResponse({ description: 'Updated master scheme' })
  updateFrontendBlocks(@Param('id') id: string, @Body() dto: UpdateFrontendBlocksDto) {
    return this.service.updateFrontendBlocks(id, dto);
  }

  @Post(':id/frontend-rows')
  @ApiOperation({ summary: 'Add a row to a frontend table block' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AddFrontendRowDto })
  @ApiCreatedResponse({ description: 'Updated frontend editor view' })
  addFrontendRow(@Param('id') id: string, @Body() dto: AddFrontendRowDto) {
    return this.service.addFrontendRow(id, dto);
  }

  @Patch(':id/frontend-rows')
  @ApiOperation({ summary: 'Update a row in a frontend table block' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateFrontendRowDto })
  @ApiOkResponse({ description: 'Updated frontend editor view' })
  updateFrontendRow(@Param('id') id: string, @Body() dto: UpdateFrontendRowDto) {
    return this.service.updateFrontendRow(id, dto);
  }

  @Delete(':id/frontend-rows')
  @ApiOperation({ summary: 'Delete a row from a frontend table block' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeleteFrontendRowDto })
  @ApiOkResponse({ description: 'Updated frontend editor view' })
  deleteFrontendRow(@Param('id') id: string, @Body() dto: DeleteFrontendRowDto) {
    return this.service.deleteFrontendRow(id, dto);
  }

  @Get(':id/regions')
  @ApiOperation({ summary: 'List regional schemes created for a master scheme' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Regional schemes for this master' })
  findRegions(@Param('id') id: string) {
    return this.service.findRegions(id);
  }

  @Post(':id/regions')
  @ApiOperation({ summary: 'Create regional scheme rows for selected regions' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: EnsureMasterRegionsDto })
  @ApiCreatedResponse({ description: 'Regional scheme rows for selected regions' })
  ensureRegions(@Param('id') id: string, @Body() dto: EnsureMasterRegionsDto) {
    return this.service.ensureRegions(id, dto);
  }

  @Patch(':id/blocks/:blockId')
  @ApiOperation({
    summary: 'Apply cell-level changes to a block in a draft master scheme',
    description:
      'Saves changes to the master JSONB, then propagates each change to all non-locked / non-skipped regional schemes using change_source = master_propagated.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Master scheme ID' })
  @ApiParam({ name: 'blockId', format: 'uuid', description: 'Block ID within the master scheme' })
  @ApiBody({ type: UpdateBlockDto })
  @ApiOkResponse({ description: 'Updated master scheme' })
  updateBlock(
    @Param('id') id: string,
    @Param('blockId') blockId: string,
    @Body() dto: UpdateBlockDto,
  ) {
    return this.service.updateBlock(id, blockId, dto);
  }

  @Get(':id/delta/summary')
  @ApiOperation({
    summary: 'Fetch DeltaItem[] for the master scheme delta panel',
    description: 'Transforms the latest delta_log ChangeRecord[] into DeltaItem[] against the master snapshot.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: '{ items, totalChanges, lastComputedAt, snapshotFrozenAt }' })
  getDeltaSummary(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getDeltaSummary(id);
  }

  @Get(':id/delta/full')
  @ApiOperation({
    summary: 'Fetch full master delta grouped by section',
    description: 'Returns DeltaItem[] grouped by blockTitle with scheme meta (cycleMonth, letterNumber).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: '{ sections, meta }' })
  getDeltaFull(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getDeltaFull(id);
  }

  @Post(':id/delta/frontend')
  @ApiOperation({
    summary: 'Persist frontend Live Delta items',
    description:
      'Stores the change log currently shown in the frontend Live Delta panel in delta_logs with master/regional references.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: SaveFrontendDeltaDto })
  @ApiCreatedResponse({ description: 'Persisted delta summary' })
  saveFrontendDelta(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveFrontendDeltaDto,
  ) {
    return this.service.saveFrontendDelta(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Deactivate a master scheme' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Master scheme deactivated' })
  delete(@Param('id') id: string) {
    return this.service.delete(id);
  }
}
