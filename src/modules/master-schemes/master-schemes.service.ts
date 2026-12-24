import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../../database/database.provider';
import { MasterSchemesRepository } from '../../repositories/master-schemes.repository';
import { RegionalSchemesRepository } from '../../repositories/regional-schemes.repository';
import { RegionalOverridesRepository } from '../../repositories/regional-overrides.repository';
import { RegionalSnapshotsRepository } from '../../repositories/regional-snapshots.repository';
import { DeltaLogsRepository } from '../../repositories/delta-logs.repository';
import { AuditLogsRepository } from '../../repositories/audit-logs.repository';
import { RegionalOverrideDocumentsRepository } from '../../repositories/regional-override-documents.repository';
import { RegionalSchemeDocumentsRepository } from '../../repositories/regional-scheme-documents.repository';
import { ResolverService } from '../../services/resolver.service';
import {
  ChangeRecord,
  DeltaEngineService,
} from '../../services/delta-engine.service';
import {
  DeltaTransformerService,
  DeltaItem,
} from '../../services/delta-transformer.service';
import { CloneSchemeDto } from './dto/clone-scheme.dto';
import {
  CreateMasterSchemeDto,
  AddFrontendRowDto,
  DeleteFrontendRowDto,
  EnsureMasterRegionsDto,
  UpdateFrontendBlocksDto,
  UpdateFrontendRowDto,
} from './dto/create-master-scheme.dto';
import {
  FrontendDeltaItemDto,
  SaveFrontendDeltaDto,
} from './dto/save-frontend-delta.dto';
import { UpdateBlockDto } from './dto/update-block.dto';
import { Block } from '../../types/block.types';

@Injectable()
export class MasterSchemesService {
  constructor(
    @Inject(KNEX_CONNECTION) private readonly knex: Knex,
    private readonly masterRepo: MasterSchemesRepository,
    private readonly regionalRepo: RegionalSchemesRepository,
    private readonly overridesRepo: RegionalOverridesRepository,
    private readonly regionalSnapshotsRepo: RegionalSnapshotsRepository,
    private readonly deltaLogsRepo: DeltaLogsRepository,
    private readonly auditRepo: AuditLogsRepository,
    private readonly deltaEngine: DeltaEngineService,
    private readonly deltaTransformer: DeltaTransformerService,
    private readonly resolverService: ResolverService,
    private readonly regionalOverrideDocumentsRepo: RegionalOverrideDocumentsRepository,
    private readonly regionalSchemeDocumentsRepo: RegionalSchemeDocumentsRepository,
  ) {}

  async findAll() {
    const schemes = await this.masterRepo.findAll();
    return schemes.map((scheme) => this.withFrontendBlocks(scheme));
  }

  async create(dto: CreateMasterSchemeDto) {
    const existingScheme = await this.masterRepo.findByCycleMonth(
      dto.cycleMonth,
    );
    if (existingScheme) {
      const normalizedTemplateId = this.normalizeTemplateId(
        dto.templateId,
        existingScheme.id,
      );
      if (
        normalizedTemplateId &&
        normalizedTemplateId ===
          this.normalizeTemplateId(existingScheme.template_id, existingScheme.id)
      ) {
        return this.withFrontendBlocks(existingScheme);
      }
      return this.applyFrontendBlocksToExistingDraft(existingScheme, dto);
    }

    const normalizedTemplateId = this.normalizeTemplateId(dto.templateId);
    const latestSchemeForTemplate = normalizedTemplateId
      ? await this.masterRepo.findLatestByTemplateId(normalizedTemplateId)
      : null;
    const blocks = latestSchemeForTemplate?.blocks
      ? this.cloneJson(latestSchemeForTemplate.blocks)
      : this.wrapFrontendSections(dto.blocks ?? []);
    const geographyScope = await this.regionCodesForIdentifiers(
      dto.geographyScope ?? [],
    );
    const regionalRegionIds = await this.regionIdsForIdentifiers(
      dto.geographyScope ?? [],
    );

    const scheme = await this.createOrReturnExisting({
      cycleMonth: dto.cycleMonth,
      createdBy: dto.createdBy,
      blocks,
      displayName: dto.name,
      templateId: normalizedTemplateId,
      geographyScope,
    });

    await this.ensureRegionalSchemes(
      scheme.id,
      regionalRegionIds,
      dto.createdBy,
    );

    await this.auditRepo.write({
      schemeId: scheme.id,
      schemeType: 'master',
      actorName: dto.createdBy,
      action: 'MASTER_CREATED',
      payload: {
        cycleMonth: dto.cycleMonth,
        name: dto.name,
        templateId: this.normalizeTemplateId(dto.templateId),
      },
    });

    return this.withFrontendBlocks(scheme);
  }

  async clone(sourceId: string, dto: CloneSchemeDto) {
    const existingScheme = await this.masterRepo.findByCycleMonth(
      dto.cycleMonth,
    );
    if (existingScheme) return existingScheme;

    const scheme = await this.masterRepo.cloneWithSnapshot({
      sourceId,
      newCycleMonth: dto.cycleMonth,
      createdBy: dto.createdBy,
    });

    await this.auditRepo.write({
      schemeId: scheme.id,
      schemeType: 'master',
      actorName: dto.createdBy,
      action: 'MASTER_CLONED',
      payload: { sourceId, cycleMonth: dto.cycleMonth },
    });

    return scheme;
  }

  async findById(id: string) {
    const scheme = await this.masterRepo.findById(id);
    if (!scheme) throw new NotFoundException(`Master scheme ${id} not found`);
    return this.withFrontendBlocks(scheme);
  }

  async findFrontendView(id: string, regionIds?: string[]) {
    const scheme = await this.findById(id);

    // Multi-region: filter blocks/rows by the union of all provided region codes.
    // No regional scheme document is created — this is a read-only filtered view.
    if (regionIds && regionIds.length > 1) {
      return this.findMultiRegionView(scheme, regionIds);
    }

    const regionId = regionIds?.[0];

    let region:
      | {
          id: string;
          code: string;
          name?: string;
        }
      | undefined;
    let regionCode: string | undefined;

    if (regionId) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      region =
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        await this.regionalRepo.findRegionByIdentifier(regionId);
      if (!region) {
        throw new NotFoundException(`Region ${regionId} not found`);
      }
      regionCode = region?.code;
    }

    const regionalScheme = region
      ? await this.regionalRepo.create({
          masterSchemeId: id,
          regionId: region.id,
          createdBy: 'current-user',
        })
      : null;

    if (regionalScheme && regionCode) {
      const document = await this.findOrCreateRegionalSchemeDocument(
        scheme,
        regionalScheme,
        {
          id: region!.id,
          code: regionCode,
          name: region?.name,
        },
      );

      return {
        scheme,
        regionalScheme,
        scope: 'region',
        regionId: region!.id,
        regionCode,
        regionalDocument: {
          id: document.id,
          masterSchemeId: document.master_scheme_id,
          regionalSchemeId: document.regional_scheme_id,
          regionId: document.region_id,
          letterTemplateId: document.letter_template_id,
          updatedAt: document.updated_at,
        },
        overrideDocument: {
          id: document.id,
          masterSchemeId: document.master_scheme_id,
          regionalSchemeId: document.regional_scheme_id,
          letterTemplateId: document.letter_template_id,
          updatedAt: document.updated_at,
        },
        sections: document.sections ?? [],
      };
    }

    const resolvedBlocks = (((scheme as any).blocks as any[]) ?? []);

    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    const allBlocks: any[] = resolvedBlocks ?? [];
    const code = regionCode;
    const visibleBlocks: any[] = code
      ? allBlocks.filter((block: any) => {
          if (block.visible === false) return false;
          // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
          const regions: string[] = (block.applicableRegions as string[]) ?? [
            'ALL',
          ];
          return regions.includes('ALL') || regions.includes(code);
        })
      : allBlocks;

    const sections = this.unwrapFrontendSections(visibleBlocks);
    const regionalDocuments =
      await this.regionalSchemeDocumentsRepo.findByMasterSchemeId(id);

    return {
      scheme,
      regionalScheme,
      scope: regionId ? 'region' : 'master',
      regionId: regionId ?? null,
      sections,
      regionalDocuments: regionalDocuments.map((document: any) => ({
        id: document.id,
        masterSchemeId: document.master_scheme_id,
        regionalSchemeId: document.regional_scheme_id,
        regionId: document.region_id,
        regionName: document.region_name,
        regionCode: document.region_code,
        letterTemplateId: document.letter_template_id,
        updatedAt: document.updated_at,
        sections: document.sections ?? [],
      })),
    };
  }

  private async findOrCreateRegionalSchemeDocument(
    scheme: any,
    regionalScheme: any,
    region: { id: string; code: string; name?: string },
  ) {
    const existing = await this.regionalSchemeDocumentsRepo.findByRegionalSchemeId(regionalScheme.id);
    if (existing) return existing;

    const overrides = await this.overridesRepo.findByScheme(regionalScheme.id);
    const resolvedBlocks = this.resolverService.resolveDocument(
      ((scheme as any).blocks as Block[]) ?? [],
      overrides,
      region.code,
      region.id,
    );
    const visibleBlocks = (resolvedBlocks ?? []).filter(
      (block: any) => block.visible !== false,
    );
    const sections = this.applyRegionalPlaceholders(
      this.filterRowsByRegionInSections(
        this.unwrapFrontendSections(visibleBlocks),
        [region.code],
      ),
      {
        regionName: region.name ?? region.code,
        letterNumber: regionalScheme.letter_number,
      },
    );

    const letterTemplateId = this.normalizeTemplateId(scheme.template_id, scheme.id);

    await this.regionalOverrideDocumentsRepo.upsert({
      masterSchemeId: scheme.id,
      regionalSchemeId: regionalScheme.id,
      letterTemplateId,
      overrides,
      resolvedBlocks: visibleBlocks,
      resolvedSections: sections,
    });

    return this.regionalSchemeDocumentsRepo.upsert({
      masterSchemeId: scheme.id,
      regionalSchemeId: regionalScheme.id,
      regionId: region.id,
      letterTemplateId,
      blocks: visibleBlocks,
      sections,
      document: {
        masterSchemeId: scheme.id,
        regionalSchemeId: regionalScheme.id,
        regionId: region.id,
        regionCode: region.code,
        regionName: region.name ?? region.code,
        letterNumber: regionalScheme.letter_number,
        templateId: letterTemplateId,
        sections,
      },
      sourcePayload: {
        overrides,
        resolver: 'master+regional-overrides',
      },
    });
  }

  async updateFrontendBlocks(id: string, dto: UpdateFrontendBlocksDto) {
    const scheme = await this.masterRepo.findById(id);
    if (!scheme) throw new NotFoundException(`Master scheme ${id} not found`);
    if (scheme.status !== 'draft') {
      throw new BadRequestException(
        `Cannot edit a ${scheme.status} master scheme`,
      );
    }

    let regionCode: string | undefined;
    let resolvedRegionId: string | undefined;
    if (dto.regionId) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const region: { id?: string; code?: string } =
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        await this.regionalRepo.findRegionByIdentifier(dto.regionId);
      regionCode = region?.code;
      resolvedRegionId = region?.id;
    }

    // Fetch all region codes once — needed for both row-fork and block deletion
    let allCodes: string[] = [];
    if (regionCode) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const allSchemes: { region_code: string }[] =
        await this.regionalRepo.findByMaster(id);
      allCodes = allSchemes.map((rs) => rs.region_code).filter(Boolean);
    }

    const existingBlocksMap = new Map<string, any>(
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return
      ((scheme.blocks as any[]) ?? []).map((b: any) => [b.blockId as string, b]),
    );

    // In regional scope: fork rows that were changed on shared-scope rows
    const incomingSections = regionCode
      ? this.applyRegionalRowFork(
          dto.blocks ?? [],
          existingBlocksMap,
          regionCode,
          allCodes,
        )
      : (dto.blocks ?? []);

    const blocks = this.wrapFrontendSections(
      incomingSections,
      existingBlocksMap,
      regionCode,
    );

    // In regional scope: restore deleted master blocks narrowed to other regions
    if (regionCode) {
      const incomingIds = new Set(
        incomingSections.map((s: any) => {
          const sourceBlockId = (s as { sourceBlockId?: string }).sourceBlockId;
          if (sourceBlockId) return sourceBlockId;
          return this.stableUuidFromString((s as { id?: string }).id ?? '');
        }),
      );
      const deletedEntries = [...existingBlocksMap.entries()].filter(
        ([bid]) => !incomingIds.has(bid),
      );
      for (const [, existingBlock] of deletedEntries) {
        const eb = existingBlock as { applicableRegions?: string[] };
        const regions: string[] = eb.applicableRegions ?? ['ALL'];
        // Regional-only block → genuinely deleted, don't restore
        if (regions.length === 1 && regions[0] === regionCode) continue;
        const newRegions = regions.includes('ALL')
          ? allCodes.filter((c) => c !== regionCode)
          : regions.filter((r) => r !== regionCode);
        if (newRegions.length > 0) {
          blocks.push({
            ...(existingBlock as object),
            applicableRegions: newRegions,
          } as unknown as Block);
        }
      }
    }

    const updated = await this.masterRepo.updateFrontendState(id, {
      blocks,
      displayName: dto.name,
      templateId: this.normalizeTemplateId(dto.templateId, id),
      geographyScope: await this.regionCodesForIdentifiers(dto.geographyScope ?? []),
    });

    await this.ensureRegionalSchemes(id, dto.geographyScope ?? [], 'system');
    if (!this.isRegionalFrontendSave(dto)) {
      await this.recomputeMasterDelta(id, updated.blocks ?? []);
    }

    await this.auditRepo.write({
      schemeId: id,
      schemeType: 'master',
      actorName: 'system',
      action: 'MASTER_FRONTEND_BLOCKS_UPDATED',
      payload: {
        blockCount: blocks.length,
        name: dto.name,
        templateId: this.normalizeTemplateId(dto.templateId, id),
        geographyScope: dto.geographyScope ?? [],
        scope: this.isRegionalFrontendSave(dto) ? 'regional' : 'master',
        regionId: resolvedRegionId ?? dto.regionId ?? null,
        regionalSchemeId: dto.regionalSchemeId ?? null,
      },
    });

    return this.withFrontendBlocks(updated);
  }

  async addFrontendRow(id: string, dto: AddFrontendRowDto) {
    return this.mutateFrontendRows(id, dto, (rows) => [
      ...rows,
      this.normalizeFrontendRow(dto.row),
    ]);
  }

  async updateFrontendRow(id: string, dto: UpdateFrontendRowDto) {
    return this.mutateFrontendRows(id, dto, (rows) => {
      if (!rows.some((row: any) => row.id === dto.rowId)) {
        throw new NotFoundException(`Row ${dto.rowId} not found`);
      }
      return (rows as Array<{ id: string }>).map((row) =>
        row.id === dto.rowId
          ? this.normalizeFrontendRow({ ...dto.row, id: dto.rowId })
          : row,
      );
    });
  }

  async deleteFrontendRow(id: string, dto: DeleteFrontendRowDto) {
    return this.mutateFrontendRows(id, dto, (rows) => {
      if (!rows.some((row: any) => row.id === dto.rowId)) {
        throw new NotFoundException(`Row ${dto.rowId} not found`);
      }
      return rows.filter((row: any) => row.id !== dto.rowId);
    });
  }

  async findRegions(id: string) {
    return this.regionalRepo.findByMaster(id);
  }

  async ensureRegions(id: string, dto: EnsureMasterRegionsDto) {
    await this.findById(id);
    return this.ensureRegionalSchemes(
      id,
      dto.regionIds,
      dto.createdBy ?? 'current-user',
    );
  }

  async delete(id: string) {
    await this.masterRepo.deactivate(id);
  }

  async saveFrontendDelta(id: string, dto: SaveFrontendDeltaDto): Promise<{
    items: DeltaItem[];
    totalChanges: number;
    lastComputedAt: string;
    snapshotFrozenAt: string;
  }> {
    const scheme = await this.masterRepo.findById(id);
    if (!scheme) throw new NotFoundException(`Master scheme ${id} not found`);

    let regionalScheme: any = null;
    if (dto.regionalSchemeId) {
      regionalScheme = await this.regionalRepo.findById(dto.regionalSchemeId);
      if (!regionalScheme) {
        throw new NotFoundException(
          `Regional scheme ${dto.regionalSchemeId} not found`,
        );
      }
      if (regionalScheme.master_scheme_id !== id) {
        throw new BadRequestException(
          `Regional scheme ${dto.regionalSchemeId} does not belong to master scheme ${id}`,
        );
      }
    }

    const masterSnapshot = await this.masterRepo.findSnapshotByMaster(id);
    const regionalSnapshot = dto.regionalSchemeId
      ? await this.regionalSnapshotsRepo.findByScheme(dto.regionalSchemeId)
      : null;
    const snapshot = regionalSnapshot ?? masterSnapshot;

    if (!snapshot) {
      throw new NotFoundException(`Snapshot for scheme ${id} not found`);
    }

    const changedBy = dto.changedBy ?? 'maker';
    const changedAt = new Date().toISOString();
    const changes = (dto.items ?? []).map((item) =>
      this.frontendDeltaItemToChangeRecord(item, changedBy, changedAt),
    );

    const schemeId = dto.regionalSchemeId ?? id;
    const schemeType = dto.regionalSchemeId ? 'regional' : 'master';

    const deltaLog = await this.deltaLogsRepo.create({
      schemeId,
      schemeType,
      snapshotId: snapshot.id,
      changes,
      masterSchemeId: id,
      regionalSchemeId: dto.regionalSchemeId ?? null,
      source: 'frontend',
    });

    const allRegions = await this.getRegionCodesForScheme(id);
    const items = this.deltaTransformer.transform(
      deltaLog.changes as ChangeRecord[],
      [],
      false,
      allRegions,
    );

    return {
      items,
      totalChanges: items.length,
      lastComputedAt: deltaLog.computed_at,
      snapshotFrozenAt: snapshot.frozen_at || '',
    };
  }

  async updateBlock(id: string, blockId: string, dto: UpdateBlockDto) {
    const scheme = await this.masterRepo.findById(id);
    if (!scheme) throw new NotFoundException(`Master scheme ${id} not found`);
    if (scheme.status !== 'draft') {
      throw new BadRequestException(
        `Cannot edit a ${scheme.status} master scheme`,
      );
    }

    const blocks: Block[] = JSON.parse(JSON.stringify(scheme.blocks));
    const block = blocks.find((b) => b.blockId === blockId);
    if (!block) throw new NotFoundException(`Block ${blockId} not found`);

    for (const change of dto.changes) {
      const config = block.config as any;
      if (!('rows' in config)) continue;

      const row = config.rows.find((r: any) => r.rowId === change.rowId);
      if (!row) continue;

      if (change.cellId) {
        const cell = (row.cells ?? []).find(
          (c: any) => c.cellId === change.cellId,
        );
        if (cell) Object.assign(cell, change.currValue);
      } else {
        if (row.benefit !== undefined) {
          Object.assign(row.benefit, change.currValue);
        } else {
          Object.assign(row, change.currValue);
        }
      }
    }

    block.lastUpdatedAt = new Date().toISOString();
    const updated = await this.masterRepo.updateBlocks(id, blocks);

    // Propagate to all non-locked, non-skipped regional schemes
    const regionalSchemes = await this.regionalRepo.findAllByMaster(id);
    const propagatable = regionalSchemes.filter(
      (rs) => rs.status !== 'locked' && rs.status !== 'skipped',
    );

    await this.knex.transaction(async (trx: Knex.Transaction) => {
      for (const rs of propagatable) {
        for (const change of dto.changes) {
          await this.overridesRepo.upsertCellChange({
            regionalSchemeId: rs.id,
            blockId,
            rowId: change.rowId,
            cellId: change.cellId,
            prevValue: change.prevValue,
            currValue: change.currValue,
            changeSource: 'master_propagated',
            changedBy: 'system',
            changedAt: new Date().toISOString(),
          }, trx);
        }
      }
    });

    await this.recomputeMasterDelta(id, updated.blocks ?? []);

    await this.auditRepo.write({
      schemeId: id,
      schemeType: 'master',
      actorName: 'system',
      action: 'MASTER_BLOCK_UPDATED',
      payload: { blockId, changes: dto.changes },
    });

    return updated;
  }

  private wrapFrontendSections(
    sections: any[],
    existingBlocksMap?: Map<string, { applicableRegions?: string[] }>,
    regionCode?: string,
  ): Block[] {
    const now = new Date().toISOString();
    const blocks = sections.map((rawSection, index) => {
      const section = JSON.parse(JSON.stringify(rawSection)) as {
        id?: string;
        sourceBlockId?: string;
        type?: string;
        title?: string;
        config?: { title?: string };
      };
      this.normalizeFrontendScopeIds(section);

      const blockId =
        section.sourceBlockId ||
        this.stableUuidFromString(section.id ?? `section-${index}`);
      delete (section as any).uiKey;

      let applicableRegions: string[];
      if (existingBlocksMap) {
        const existing = existingBlocksMap.get(blockId);
        applicableRegions = existing
          ? (existing.applicableRegions ?? ['ALL'])
          : regionCode
            ? [regionCode]
            : ['ALL'];
      } else {
        applicableRegions = ['ALL'];
      }

      return {
        blockId,
        type: this.mapFrontendType(section.type ?? ''),
        title:
          section.config?.title ||
          section.title ||
          section.type ||
          `Section ${index + 1}`,
        visible: true,
        applicableRegions,
        source: 'master',
        lastUpdatedAt: now,
        config: {
          frontendSection: section,
        },
      };
    }) as unknown as Block[];

    return this.uniqueBlocksByBlockId(blocks) as unknown as Block[];
  }

  private unwrapFrontendSections(blocks: any[]) {
    const sections = this.uniqueBlocksByBlockId(blocks ?? []).map((block, index) => {
      const normalizedSection = this.normalizeFrontendSection(block, index);
      if (normalizedSection) return normalizedSection;

      if (block?.id && block?.type && block?.config) return block;
      return {
        id: block.blockId || block.id,
        type: 'note',
        title: block.title,
        order: 0,
        config: { prefix: '', content: block.title || '' },
      };
    });

    return this.sortFrontendSections(sections);
  }

  private applyRegionalPlaceholders(
    sections: any[],
    replacements: { regionName: string; letterNumber: string },
  ) {
    const json = JSON.stringify(sections ?? []);
    return JSON.parse(
      json
        .replace(/\[REGION_NAME\]/g, replacements.regionName)
        .replace(/\[Region\]/g, replacements.regionName)
        .replace(/\[LETTER_NUMBER\]/g, replacements.letterNumber),
    );
  }

  private async findMultiRegionView(scheme: any, regionIds: string[]) {
    const resolved = await Promise.all(
      regionIds.map((rid) => this.regionalRepo.findRegionByIdentifier(rid)),
    );
    const validRegions = resolved.filter(Boolean) as { id: string; code: string; name?: string }[];
    if (validRegions.length === 0) throw new NotFoundException('No valid regions found');

    const regionCodes = validRegions.map((r) => r.code);
    const codeSet = new Set(regionCodes);

    const allBlocks: any[] = ((scheme as any).blocks as any[]) ?? [];
    const visibleBlocks = allBlocks.filter((block: any) => {
      if (block.visible === false) return false;
      const applicable: string[] = (block.applicableRegions as string[]) ?? ['ALL'];
      return applicable.includes('ALL') || applicable.some((r) => codeSet.has(r));
    });

    const sections = this.filterRowsByRegionInSections(
      this.unwrapFrontendSections(visibleBlocks),
      regionCodes,
    );

    return {
      scheme,
      scope: 'multi-region' as const,
      regionIds,
      regionCodes,
      sections,
    };
  }

  private withFrontendBlocks<T extends { blocks?: any[] }>(scheme: T): T {
    return {
      ...scheme,
      blocks: this.normalizeBlocksForFrontend(scheme.blocks ?? []),
    };
  }

  private normalizeBlocksForFrontend(blocks: any[]) {
    return this.uniqueBlocksByBlockId(blocks ?? []).map((block, index) => {
      const normalizedSection = this.normalizeFrontendSection(block, index);
      if (!normalizedSection || !block?.config?.frontendSection) return block;

      const { rows: _legacyRows, ...restConfig } = block.config || {};
      return {
        ...block,
        config: {
          ...restConfig,
          frontendSection: normalizedSection,
        },
      };
    });
  }

  private uniqueBlocksByBlockId(blocks: any[]) {
    const merged = new Map<string, any>();
    const result: any[] = [];

    for (const block of blocks ?? []) {
      const blockId = block?.blockId;
      if (!blockId) {
        result.push(block);
        continue;
      }

      const existing = merged.get(blockId);
      if (!existing) {
        merged.set(blockId, block);
        result.push(block);
        continue;
      }

      const existingRegions = Array.isArray(existing.applicableRegions)
        ? existing.applicableRegions
        : ['ALL'];
      const nextRegions = Array.isArray(block.applicableRegions)
        ? block.applicableRegions
        : ['ALL'];
      existing.applicableRegions = this.mergeRegionScopes(
        existingRegions,
        nextRegions,
      );

      if (
        this.countFrontendRows(block) > this.countFrontendRows(existing)
      ) {
        existing.config = block.config;
        existing.title = block.title ?? existing.title;
        existing.type = block.type ?? existing.type;
      }
    }

    return result;
  }

  private mergeRegionScopes(first: string[], second: string[]) {
    if (first.includes('ALL') || second.includes('ALL')) return ['ALL'];
    return Array.from(new Set([...first, ...second]));
  }

  private sortFrontendSections(sections: any[]) {
    return [...(sections ?? [])].sort((a, b) => {
      const ao = this.frontendSectionOrder(a);
      const bo = this.frontendSectionOrder(b);
      if (ao !== bo) return ao - bo;
      return String(a?.id ?? '').localeCompare(String(b?.id ?? ''));
    });
  }

  private frontendSectionOrder(section: any) {
    const sequence: Record<string, number> = {
      'inst-header': 0,
      'inst-intro': 1,
      'inst-inbill-emulsions': 2,
      'inst-inbill-enamels': 3,
      'inst-inbill-allwood': 4,
      'inst-value-slabs': 5,
      'inst-value-slabs-wb-ne': 5,
      'inst-early-bird': 6,
      'inst-bonanza': 7,
      'inst-bonanza-mpe': 7.1,
      'inst-bonanza-product-groups': 7.2,
      'inst-luxury': 8,
      'inst-luxury-kolkata': 8.5,
      'inst-premium': 9,
      'inst-vol-slabs-base': 10,
      'inst-vol-slabs-kar-east-west': 10.1,
      'inst-vol-slabs-tnns': 10.1,
      'inst-vol-slabs-tnch': 10.1,
      'inst-vol-slabs-ap-tel': 10.1,
      'inst-vol-slabs-cement-st-primers': 10.2,
      'inst-vol-slabs-rm': 10.3,
      'inst-vol-slabs-st-primers': 10.5,
      'inst-vol-slabs-lustre': 10.6,
      'inst-vol-slabs-salt-seal': 10.9,
      'inst-vol-slabs-sparkle-gifts': 10.95,
      'inst-ipl-ticket-kolkata': 10.98,
      'inst-allwood-schemes': 11,
      'inst-notes': 12,
      'inst-footer': 13,
    };

    const mapped = sequence[String(section?.id ?? '')];
    if (mapped !== undefined) return mapped;
    const numeric = Number(section?.order);
    return Number.isFinite(numeric) ? numeric : 999;
  }

  private countFrontendRows(block: any) {
    let count = 0;
    const visit = (value: any) => {
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      if (Array.isArray(value.rows)) {
        count += value.rows.length;
      }
      Object.values(value).forEach(visit);
    };
    visit(block?.config?.frontendSection);
    return count;
  }

  private normalizeFrontendSection(block: any, index: number) {
    const rawSection = block?.config?.frontendSection;
    if (!rawSection) return null;

    const section = JSON.parse(JSON.stringify(rawSection));
    section.sourceBlockId = block.blockId || section.sourceBlockId;
    section.order = section.order ?? index;
    section.config = section.config || {};
    section.config.blocks = Array.isArray(section.config.blocks)
      ? section.config.blocks
      : [];

    const legacyRows = Array.isArray(block?.config?.rows)
      ? block.config.rows
      : [];
    if (legacyRows.length > 0) {
      section.config.blocks = section.config.blocks.map((child: any) => {
        if (child.type !== 'table') return child;
        const childRows = Array.isArray(child.config?.rows)
          ? child.config.rows
          : [];
        if (childRows.length > 0) return child;
        return {
          ...child,
          config: {
            ...(child.config || {}),
            rows: legacyRows,
          },
        };
      });
    }

    this.normalizeFrontendScopeIds(section);
    return section;
  }

  private async mutateFrontendRows(
    id: string,
    target: {
      sectionId: string;
      blockId: string;
      childId?: string;
      regionId?: string;
      regionalSchemeId?: string;
    },
    mutate: (rows: any[]) => any[],
  ) {
    const scheme = await this.masterRepo.findById(id);
    if (!scheme) throw new NotFoundException(`Master scheme ${id} not found`);
    if (scheme.status !== 'draft') {
      throw new BadRequestException(
        `Cannot edit a ${scheme.status} master scheme`,
      );
    }

    const sections = this.unwrapFrontendSections(scheme.blocks ?? []);
    const section = sections.find((item: any) => item.id === target.sectionId);
    if (!section)
      throw new NotFoundException(`Section ${target.sectionId} not found`);

    const block = (section.config?.blocks ?? []).find(
      (item: any) => item.id === target.blockId,
    );
    if (!block)
      throw new NotFoundException(`Block ${target.blockId} not found`);

    if (target.childId) {
      const child = (block.config?.children ?? []).find(
        (item: any) => item.id === target.childId,
      );
      if (!child)
        throw new NotFoundException(`Child table ${target.childId} not found`);
      child.config = child.config ?? {};
      child.config.rows = mutate(
        Array.isArray(child.config.rows) ? child.config.rows : [],
      );
    } else {
      block.config = block.config ?? {};
      block.config.rows = mutate(
        Array.isArray(block.config.rows) ? block.config.rows : [],
      );
    }

    const existingBlocksMap = new Map<string, { applicableRegions?: string[] }>(
      ((scheme.blocks as any[]) ?? []).map((b: any) => [
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        b.blockId as string,
        b as { applicableRegions?: string[] },
      ]),
    );
    const updated = await this.masterRepo.updateFrontendState(id, {
      blocks: this.wrapFrontendSections(sections, existingBlocksMap),
      displayName: scheme.display_name,
      templateId: this.normalizeTemplateId(scheme.template_id, id),
      geographyScope: await this.regionCodesForIdentifiers(scheme.geography_scope ?? []),
    });

    if (!this.isRegionalFrontendSave(target)) {
      await this.recomputeMasterDelta(id, updated.blocks ?? []);
    }

    await this.auditRepo.write({
      schemeId: id,
      schemeType: 'master',
      actorName: 'system',
      action: 'MASTER_FRONTEND_ROW_MUTATED',
      payload: {
        ...target,
        scope: this.isRegionalFrontendSave(target) ? 'regional' : 'master',
      },
    });

    return {
      scheme: this.withFrontendBlocks(updated),
      sections: this.unwrapFrontendSections(updated.blocks ?? []),
    };
  }

  async getDeltaSummary(id: string): Promise<{
    items: DeltaItem[];
    totalChanges: number;
    lastComputedAt: string;
    snapshotFrozenAt: string;
  }> {
    const scheme = await this.masterRepo.findById(id);
    if (!scheme) throw new NotFoundException(`Master scheme ${id} not found`);

    const deltaLogs = await this.deltaLogsRepo.findHistoryByScheme(id);
    if (deltaLogs.length === 0) {
      return {
        items: [],
        totalChanges: 0,
        lastComputedAt: new Date().toISOString(),
        snapshotFrozenAt: '',
      };
    }

    const snapshot = await this.masterRepo.findSnapshotByMaster(id);
    const allRegions = await this.getRegionCodesForScheme(id);
    const items = deltaLogs.flatMap((deltaLog) => {
      const changes: ChangeRecord[] = (deltaLog.changes ?? []).map(
        (change: ChangeRecord) => ({
          ...change,
          changedAt: deltaLog.computed_at,
          isUnsaved: false,
        }),
      );
      return this.deltaTransformer.transform(changes, [], false, allRegions);
    });

    return {
      items,
      totalChanges: items.length,
      lastComputedAt: deltaLogs[0].computed_at,
      snapshotFrozenAt: snapshot?.frozen_at || '',
    };
  }

  async getDeltaFull(id: string): Promise<{
    sections: Array<{
      blockId: string;
      blockTitle: string;
      changes: DeltaItem[];
      totalChanges: number;
    }>;
    meta: {
      totalChanges: number;
      lastComputedAt: string;
      snapshotFrozenAt: string;
      cycleMonth: string;
      letterNumber: string;
    };
  }> {
    const scheme = await this.masterRepo.findById(id);
    if (!scheme) throw new NotFoundException(`Master scheme ${id} not found`);

    const summary = await this.getDeltaSummary(id);

    const grouped = new Map<
      string,
      { blockId: string; blockTitle: string; changes: DeltaItem[] }
    >();
    summary.items.forEach((item) => {
      if (!grouped.has(item.sectionTitle)) {
        grouped.set(item.sectionTitle, {
          blockId: '',
          blockTitle: item.sectionTitle,
          changes: [],
        });
      }
      grouped.get(item.sectionTitle)!.changes.push(item);
    });

    const deltaLog = await this.deltaLogsRepo.findLatestByScheme(id);
    if (deltaLog) {
      (deltaLog.changes as any[]).forEach((c: any) => {
        const group = grouped.get(c.blockTitle);
        if (group && !group.blockId) group.blockId = c.blockId;
      });
    }

    const sections = [...grouped.values()].map((g) => ({
      ...g,
      totalChanges: g.changes.length,
    }));

    return {
      sections,
      meta: {
        totalChanges: summary.totalChanges,
        lastComputedAt: summary.lastComputedAt,
        snapshotFrozenAt: summary.snapshotFrozenAt,
        cycleMonth: scheme.cycle_month || '',
        letterNumber: scheme.letter_number || '',
      },
    };
  }

  private async recomputeMasterDelta(
    id: string,
    currentBlocks: Block[],
  ): Promise<void> {
    const snapshot = await this.masterRepo.findSnapshotByMaster(id);
    if (!snapshot) return;

    // Block-structure changes (added, removed, reordered)
    const changes = this.deltaEngine.computeDelta(
      currentBlocks,
      snapshot.blocks,
    );

    // Content changes inside frontendSection (delta engine only reads config.rows, not config.frontendSection)
    const snapBlockMap = new Map(
      (snapshot.blocks as any[]).map((b: any) => [b.blockId, b]),
    );
    for (const block of currentBlocks as any[]) {
      const snapBlock = snapBlockMap.get(block.blockId as string);
      if (!snapBlock) continue; // already captured as BLOCK_ADDED
      const curr: any = block.config?.frontendSection;
      const snap: any = snapBlock.config?.frontendSection;
      if (!curr || !snap) continue;
      const blockId: string = block.blockId as string;
      const blockTitle: string = block.title as string;
      const sectionChanges = this.deltaEngine.computeFrontendSectionDelta(
        blockId,
        blockTitle,
        curr,
        snap,
      );
      changes.push(...sectionChanges);
    }

    if (changes.length === 0 || this.isMassTemplateReplacementDelta(changes)) {
      return;
    }

    await this.deltaLogsRepo.create({
      schemeId: id,
      schemeType: 'master',
      snapshotId: snapshot.id,
      changes,
      masterSchemeId: id,
      regionalSchemeId: null,
      source: 'engine',
    });
  }

  private isRegionalFrontendSave(value: {
    regionId?: string;
    regionalSchemeId?: string;
  }): boolean {
    return Boolean(value.regionId || value.regionalSchemeId);
  }

  private isMassTemplateReplacementDelta(changes: ChangeRecord[]): boolean {
    const blockAdds = changes.filter(
      (change) => change.changeType === 'BLOCK_ADDED',
    ).length;
    const blockRemoves = changes.filter(
      (change) => change.changeType === 'BLOCK_REMOVED',
    ).length;
    const onlyBlockReplacement = changes.every((change) =>
      ['BLOCK_ADDED', 'BLOCK_REMOVED'].includes(change.changeType),
    );

    return onlyBlockReplacement && blockAdds > 5 && blockRemoves > 5;
  }

  private frontendDeltaItemToChangeRecord(
    item: FrontendDeltaItemDto,
    changedBy: string,
    fallbackChangedAt: string,
  ): ChangeRecord {
    return {
      changeType: this.frontendDeltaKindToChangeType(item.kind),
      blockId: this.stableUuidFromString(item.sectionTitle || item.label),
      blockTitle: item.sectionTitle || 'Frontend change',
      prev: null,
      curr: null,
      changeSource: item.changeSource ?? 'regional',
      fields: item.fields ?? [],
      label: item.label,
      scope: item.scope ?? [],
      changedBy: item.changedBy ?? changedBy,
      changedAt: item.changedAt ?? fallbackChangedAt,
      isUnsaved: false,
    };
  }

  private frontendDeltaKindToChangeType(
    kind: FrontendDeltaItemDto['kind'],
  ): ChangeRecord['changeType'] {
    switch (kind) {
      case 'added':
      case 'new':
        return 'BLOCK_ADDED';
      case 'removed':
        return 'BLOCK_REMOVED';
      case 'modified':
      default:
        return 'CELL_CHANGED';
    }
  }

  private normalizeFrontendScopeIds(value: any) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach((item) => this.normalizeFrontendScopeIds(item));
      return;
    }

    if (
      'scopeIds' in value &&
      Array.isArray(value.scopeIds) &&
      value.scopeIds.length === 0
    ) {
      value.scopeIds = ['ALL'];
    }

    Object.values(value).forEach((item) =>
      this.normalizeFrontendScopeIds(item),
    );
  }

  private normalizeFrontendRow(row: any) {
    const normalized = JSON.parse(JSON.stringify(row ?? {}));
    if (!normalized.id) {
      normalized.id = `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
    if (
      !Array.isArray(normalized.scopeIds) ||
      normalized.scopeIds.length === 0
    ) {
      normalized.scopeIds = ['ALL'];
    }
    return normalized;
  }

  private mapFrontendType(type: string): Block['type'] {
    switch (type) {
      case 'in-bill-table':
        return 'inbill_table';
      case 'value-slabs':
      case 'early-bird':
      case 'grid-table':
        return 'slab_table';
      case 'bonanza':
        return 'gift_table';
      case 'image':
        return 'campaign';
      case 'footer':
        return 'footer';
      default:
        return 'prose_note';
    }
  }

  private stableUuidFromString(value: string): string {
    const crypto = require('crypto');
    const hex = crypto
      .createHash('sha1')
      .update(value)
      .digest('hex')
      .slice(0, 32);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }

  private cloneJson<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  private async createOrReturnExisting(params: {
    cycleMonth: string;
    createdBy: string;
    blocks: Block[];
    displayName?: string;
    templateId?: string | null;
    geographyScope?: string[];
  }) {
    try {
      return await this.masterRepo.create(params);
    } catch (error: any) {
      if (
        error?.code === '23505' &&
        error?.constraint === 'master_schemes_cycle_month_key'
      ) {
        const existingScheme = await this.masterRepo.findByCycleMonth(
          params.cycleMonth,
        );
        if (existingScheme?.status === 'draft') {
          return this.masterRepo.updateFrontendState(existingScheme.id, {
            blocks: params.blocks,
            displayName: params.displayName,
            templateId: this.normalizeTemplateId(params.templateId, existingScheme.id),
            geographyScope: params.geographyScope,
          });
        }
        if (existingScheme) return existingScheme;
      }

      throw error;
    }
  }

  private async applyFrontendBlocksToExistingDraft(
    existingScheme: any,
    dto: CreateMasterSchemeDto,
  ) {
    if (existingScheme.status !== 'draft' || !dto.blocks) return existingScheme;

    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    const existingBlocks: any[] = (existingScheme.blocks as any[]) ?? [];
    const existingBlocksMap = new Map<string, { applicableRegions?: string[] }>(
      existingBlocks.map((b: any) => [
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        b.blockId as string,
        b as { applicableRegions?: string[] },
      ]),
    );
    const blocks = this.wrapFrontendSections(dto.blocks, existingBlocksMap);
    const geographyScope = await this.regionCodesForIdentifiers(
      dto.geographyScope ?? [],
    );
    const regionalRegionIds = await this.regionIdsForIdentifiers(
      dto.geographyScope ?? [],
    );
    const updated = await this.masterRepo.updateFrontendState(
      existingScheme.id,
      {
        blocks,
        displayName: dto.name,
        templateId: this.normalizeTemplateId(dto.templateId, existingScheme.id),
        geographyScope,
      },
    );

    await this.ensureRegionalSchemes(
      existingScheme.id,
      regionalRegionIds,
      dto.createdBy,
    );

    await this.auditRepo.write({
      schemeId: existingScheme.id,
      schemeType: 'master',
      actorName: dto.createdBy,
      action: 'MASTER_TEMPLATE_APPLIED',
      payload: {
        cycleMonth: dto.cycleMonth,
        name: dto.name,
        templateId: this.normalizeTemplateId(dto.templateId, existingScheme.id),
        blockCount: blocks.length,
      },
    });

    return updated;
  }

  private async ensureRegionalSchemes(
    masterSchemeId: string,
    regionIds: string[],
    createdBy: string,
  ) {
    const uniqueRegionIds = await this.regionIdsForIdentifiers(regionIds);
    const regionalSchemes: any[] = [];

    for (const regionId of uniqueRegionIds) {
      regionalSchemes.push(
        await this.regionalRepo.create({
          masterSchemeId,
          regionId,
          createdBy,
        }),
      );
    }

    return regionalSchemes;
  }

  private async regionIdsForIdentifiers(regionIdentifiers: string[] = []) {
    const ids: string[] = [];
    for (const identifier of Array.from(new Set(regionIdentifiers.filter(Boolean)))) {
      if (identifier === 'ALL' || identifier === 'all-zone' || identifier === 'pan-india') {
        continue;
      }
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const region: { id?: string } =
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        await this.regionalRepo.findRegionByIdentifier(identifier);
      if (region?.id) ids.push(region.id);
    }
    return Array.from(new Set(ids));
  }

  private async regionCodesForIdentifiers(regionIdentifiers: string[] = []) {
    const codes: string[] = [];
    for (const identifier of Array.from(new Set(regionIdentifiers.filter(Boolean)))) {
      if (identifier === 'ALL' || identifier === 'all-zone' || identifier === 'pan-india') {
        codes.push('ALL');
        continue;
      }
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const region: { code?: string } =
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        await this.regionalRepo.findRegionByIdentifier(identifier);
      codes.push(region?.code ?? identifier);
    }
    return Array.from(new Set(codes));
  }

  // ─── Regional row fork ───────────────────────────────────────────────────────

  /**
   * Pre-processes incoming sections before wrapping.
   * For every row that has been changed on a shared-scope position, inserts
   * the narrowed original row (for other regions) and a new forked row (for
   * the current region only).  Unchanged shared rows keep their existing scope.
   */
  private applyRegionalRowFork(
    sections: any[],
    existingBlocksMap: Map<string, any>,
    regionCode: string,
    allCodes: string[],
  ): any[] {
    return sections.map((rawSection: any) => {
      const section = JSON.parse(JSON.stringify(rawSection)) as any;
      const blockId =
        (section as { sourceBlockId?: string }).sourceBlockId ||
        this.stableUuidFromString((section as { id?: string }).id ?? '');
      const existingBlock = existingBlocksMap.get(blockId);
      if (!existingBlock) return section;

      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      const existingSection = (existingBlock as any)?.config?.frontendSection;
      if (!existingSection) return section;

      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      this.forkRowsInConfig(
        (section as any).config,
        (existingSection as any).config,
        regionCode,
        allCodes,
      );
      return section;
    });
  }

  /** Recursively walks a section config tree, applying fork logic to every rows array. */
  private forkRowsInConfig(
    currConfig: any,
    existingConfig: any,
    regionCode: string,
    allCodes: string[],
  ): void {
    if (!currConfig || !existingConfig) return;

    // Direct rows (grid-table, bonanza, simple table)
    if (
      Array.isArray(currConfig.rows) &&
      Array.isArray(existingConfig.rows)
    ) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      currConfig.rows = this.forkRowArray(
        currConfig.rows as any[],
        existingConfig.rows as any[],
        regionCode,
        allCodes,
      );
    }

    // Nested blocks (composite-preset, in-bill-table)
    if (
      Array.isArray(currConfig.blocks) &&
      Array.isArray(existingConfig.blocks)
    ) {
      for (const currBlock of currConfig.blocks as any[]) {
        const existingBlock = (existingConfig.blocks as any[]).find(
          (b: any) => (b as any).id === (currBlock as any).id,
        );
        if (existingBlock) {
          this.forkRowsInConfig(
            (currBlock as any).config,
            (existingBlock as any).config,
            regionCode,
            allCodes,
          );
        }
      }
    }

    // Tables array (value-slabs, early-bird)
    if (
      Array.isArray(currConfig.tables) &&
      Array.isArray(existingConfig.tables)
    ) {
      for (let i = 0; i < (currConfig.tables as any[]).length; i++) {
        const currTable = (currConfig.tables as any[])[i];
        const existingTable = (existingConfig.tables as any[])[i];
        if (
          existingTable &&
          Array.isArray((currTable as any).rows) &&
          Array.isArray((existingTable as any).rows)
        ) {
          // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
          (currTable as any).rows = this.forkRowArray(
            (currTable as any).rows as any[],
            (existingTable as any).rows as any[],
            regionCode,
            allCodes,
          );
        }
      }
    }

    // Children (multi-table-layout, horizontal rows)
    if (
      Array.isArray(currConfig.children) &&
      Array.isArray(existingConfig.children)
    ) {
      for (const currChild of currConfig.children as any[]) {
        const existingChild = (existingConfig.children as any[]).find(
          (c: any) => (c as any).id === (currChild as any).id,
        );
        if (existingChild) {
          this.forkRowsInConfig(
            (currChild as any).config,
            (existingChild as any).config,
            regionCode,
            allCodes,
          );
        }
      }
    }
  }

  /**
   * Core fork logic for a flat rows array:
   *  - New row (no master equivalent)  → tag with [regionCode]
   *  - Unchanged shared row            → preserve existing applicableRegions
   *  - Single-region row               → update in place, preserve scope
   *  - Changed shared row              → restore narrowed original + add regional fork
   */
  private forkRowArray(
    incomingRows: any[],
    existingRows: any[],
    regionCode: string,
    allCodes: string[],
  ): any[] {
    const existingRowMap = new Map<string, any>(
      existingRows.map((r: any) => [(r as any).id as string, r]),
    );
    const result: any[] = [];

    for (const incomingRow of incomingRows) {
      const existingRow = existingRowMap.get((incomingRow as any).id as string);

      if (!existingRow) {
        // Brand-new row — scope it to this region only
        result.push({
          ...(incomingRow as object),
          applicableRegions: [regionCode],
          scopeIds: [regionCode],
        });
        continue;
      }

      const existingRegions: string[] =
        ((existingRow as any).applicableRegions as string[]) ?? ['ALL'];
      const isShared =
        existingRegions.includes('ALL') || existingRegions.length > 1;

      if (!isShared) {
        // Already exclusively scoped to one region — update in place, preserve scope
        result.push({ ...(incomingRow as object), applicableRegions: existingRegions });
        continue;
      }

      if (!this.rowContentChanged(incomingRow, existingRow)) {
        // Unchanged shared row — preserve original scope
        result.push({ ...(incomingRow as object), applicableRegions: existingRegions });
        continue;
      }

      // ── FORK ──────────────────────────────────────────────────────────────
      // 1. Restore the original row for every region except the current one,
      //    narrowing both applicableRegions and scopeIds
      const narrowedRegions = existingRegions.includes('ALL')
        ? allCodes.filter((c) => c !== regionCode)
        : existingRegions.filter((r) => r !== regionCode);

      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      const rawScopeIds: unknown = (existingRow as any).scopeIds;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const existingScopeIds: string[] = Array.isArray(rawScopeIds)
        ? rawScopeIds
        : ['ALL'];
      const narrowedScopeIds = existingScopeIds.includes('ALL')
        ? allCodes.filter((c) => c !== regionCode)
        : existingScopeIds.filter((r) => r !== regionCode);

      if (narrowedRegions.length > 0) {
        result.push({
          ...(existingRow as object),
          applicableRegions: narrowedRegions,
          scopeIds:
            narrowedScopeIds.length > 0 ? narrowedScopeIds : narrowedRegions,
        });
      }

      // 2. Add the forked row for the current region with a stable new ID,
      //    setting both applicableRegions and scopeIds to [regionCode]
      const forkId = this.stableUuidFromString(
        ((incomingRow as any).id as string) + '-' + regionCode,
      );
      result.push({
        ...(incomingRow as object),
        id: forkId,
        applicableRegions: [regionCode],
        scopeIds: [regionCode],
      });
    }

    return result;
  }

  /** Deep-compare two rows ignoring scope/source metadata fields. */
  private rowContentChanged(incoming: any, existing: any): boolean {
    const stripMeta = (r: any): Record<string, unknown> => {
      const copy = { ...(r as Record<string, unknown>) };
      delete copy['applicableRegions'];
      delete copy['_source'];
      delete copy['_isRegional'];
      return copy;
    };
    return JSON.stringify(stripMeta(incoming)) !== JSON.stringify(stripMeta(existing));
  }

  // ─── Regional row filter (read path) ─────────────────────────────────────

  /** Deep-clone sections and remove rows not visible for the given region codes. */
  private filterRowsByRegionInSections(sections: any[], regionCodes: string[]): any[] {
    return sections.map((section: any) => {
      const cloned = JSON.parse(JSON.stringify(section)) as any;
      if ((cloned as any).config) {
        this.filterRowsInConfig((cloned as any).config, regionCodes);
      }
      return cloned;
    });
  }

  /** Recursively filter rows in a config tree to only those visible for the given region codes. */
  private filterRowsInConfig(config: any, regionCodes: string[]): void {
    if (!config) return;

    const codeSet = new Set(regionCodes);
    const rowVisible = (row: any): boolean => {
      const regions: string[] =
        ((row as any).applicableRegions as string[]) ?? ['ALL'];
      return regions.includes('ALL') || regions.some((r) => codeSet.has(r));
    };

    if (Array.isArray(config.rows)) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      config.rows = (config.rows as any[]).filter(rowVisible);
    }

    if (Array.isArray(config.blocks)) {
      for (const block of config.blocks as any[]) {
        if ((block as any).config) {
          this.filterRowsInConfig((block as any).config, regionCodes);
        }
      }
    }

    if (Array.isArray(config.tables)) {
      for (const table of config.tables as any[]) {
        if (Array.isArray((table as any).rows)) {
          // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
          (table as any).rows = ((table as any).rows as any[]).filter(rowVisible);
        }
      }
    }

    if (Array.isArray(config.children)) {
      for (const child of config.children as any[]) {
        if ((child as any).config) {
          this.filterRowsInConfig((child as any).config, regionCodes);
        }
      }
    }
  }

  private async getRegionCodesForScheme(masterSchemeId: string): Promise<string[]> {
    const regionalSchemes = await this.regionalRepo.findByMaster(masterSchemeId);
    return regionalSchemes.map((rs: any) => rs.region_code as string).filter(Boolean);
  }

  private normalizeTemplateId(templateId?: string | null, masterSchemeId?: string) {
    if (!templateId || templateId === masterSchemeId) return null;
    return templateId;
  }
}
