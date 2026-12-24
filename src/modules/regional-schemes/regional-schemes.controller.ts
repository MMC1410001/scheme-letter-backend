import {
  Controller, Get, Patch, Post, Param, Body, Query, ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiParam, ApiQuery, ApiBody, ApiOkResponse, ApiCreatedResponse,
} from '@nestjs/swagger';
import { RegionalSchemesService } from './regional-schemes.service';
import { UpsertOverridesDto } from './dto/upsert-overrides.dto';

@ApiTags('regional-schemes')
@Controller('regional-schemes')
export class RegionalSchemesController {
  constructor(private readonly service: RegionalSchemesService) {}

  @Get(':id/resolve')
  @ApiOperation({
    summary: 'Resolve a regional scheme into its final document',
    description:
      'Applies all overrides on top of master blocks across 5 passes. Pass 5 (region filter) only runs when regionCode is supplied.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiQuery({ name: 'regionCode', required: false, example: 'UP_CENTRAL', description: 'When provided, hides blocks/rows not applicable to this region' })
  @ApiOkResponse({ description: 'Resolved blocks array' })
  resolve(@Param('id') id: string, @Query('regionCode') regionCode?: string) {
    return this.service.resolve(id, regionCode);
  }

  @Patch(':id/overrides')
  @ApiOperation({
    summary: 'Upsert override operations on a regional scheme',
    description:
      'Routes each operation to the correct repository method, resolves the full document, computes a delta against the snapshot, and writes a delta log.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpsertOverridesDto })
  @ApiOkResponse({ description: '{ resolvedBlocks, delta }' })
  upsertOverrides(@Param('id') id: string, @Body() dto: UpsertOverridesDto) {
    return this.service.upsertOverrides(id, dto);
  }

  @Get(':id/delta')
  @ApiOperation({ summary: 'Fetch the latest raw delta log for a regional scheme' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Latest delta_logs row with full changes array' })
  getDelta(@Param('id') id: string) {
    return this.service.getDelta(id);
  }

  @Get(':id/delta/summary')
  @ApiOperation({
    summary: 'Fetch DeltaItem[] for the frontend delta panel',
    description: 'Transforms ChangeRecord[] into DeltaItem[] with attribution (changedBy, changedAt) from regional_overrides.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: '{ items, totalChanges, lastComputedAt, snapshotFrozenAt }' })
  getDeltaSummary(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getDeltaSummary(id);
  }

  @Get(':id/delta/full')
  @ApiOperation({
    summary: 'Fetch full delta grouped by section',
    description: 'Returns DeltaItem[] grouped by blockTitle with scheme meta (cycleMonth, letterNumber, regionCode).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: '{ sections, meta }' })
  getDeltaFull(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getDeltaFull(id);
  }

  @Post(':id/generate-pdf')
  @ApiOperation({ summary: 'Trigger PDF generation for a regional scheme' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiCreatedResponse({ description: '{ jobId, pdfRecordId, status }' })
  generatePdf(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.generatePdf(id);
  }

  @Get(':id/pdfs')
  @ApiOperation({ summary: 'List all PDF generation records for a regional scheme' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Array of generated_pdfs rows ordered by created_at DESC' })
  getPdfHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getPdfHistory(id);
  }

  @Get('pdfs/:pdfRecordId/status')
  @ApiOperation({ summary: 'Get the current status of a PDF generation record' })
  @ApiParam({ name: 'pdfRecordId', format: 'uuid' })
  @ApiOkResponse({ description: 'Single generated_pdfs row' })
  getPdfStatus(@Param('pdfRecordId', ParseUUIDPipe) pdfRecordId: string) {
    return this.service.getPdfStatus(pdfRecordId);
  }
}
