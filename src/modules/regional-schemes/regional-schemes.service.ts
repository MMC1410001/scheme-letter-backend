import { Injectable, NotFoundException, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../../database/database.provider';
import { RegionalSchemesRepository } from '../../repositories/regional-schemes.repository';
import { MasterSchemesRepository } from '../../repositories/master-schemes.repository';
import { RegionalOverridesRepository } from '../../repositories/regional-overrides.repository';
import { RegionalSnapshotsRepository } from '../../repositories/regional-snapshots.repository';
import { DeltaLogsRepository } from '../../repositories/delta-logs.repository';
import { AuditLogsRepository } from '../../repositories/audit-logs.repository';
import { RegionalOverrideDocumentsRepository } from '../../repositories/regional-override-documents.repository';
import { RegionalSchemeDocumentsRepository } from '../../repositories/regional-scheme-documents.repository';
import { ResolverService } from '../../services/resolver.service';
import { DeltaEngineService, ChangeRecord } from '../../services/delta-engine.service';
import { DeltaTransformerService, DeltaItem } from '../../services/delta-transformer.service';
import { UpsertOverridesDto } from './dto/upsert-overrides.dto';
import { Block } from '../../types/block.types';
import { GeneratedPdfsRepository } from '../../repositories/generated-pdfs.repository';

@Injectable()
export class RegionalSchemesService {
  constructor(
    @Inject(KNEX_CONNECTION) private readonly knex: Knex,
    private readonly regionalRepo: RegionalSchemesRepository,
    private readonly masterRepo: MasterSchemesRepository,
    private readonly overridesRepo: RegionalOverridesRepository,
    private readonly snapshotsRepo: RegionalSnapshotsRepository,
    private readonly deltaLogsRepo: DeltaLogsRepository,
    private readonly auditRepo: AuditLogsRepository,
    private readonly resolverService: ResolverService,
    private readonly deltaEngine: DeltaEngineService,
    private readonly deltaTransformer: DeltaTransformerService,
    private readonly regionalOverrideDocumentsRepo: RegionalOverrideDocumentsRepository,
    private readonly regionalSchemeDocumentsRepo: RegionalSchemeDocumentsRepository,
    private readonly generatedPdfsRepo: GeneratedPdfsRepository,
  ) {}

  async resolve(id: string, regionCode?: string) {
    const rs = await this.regionalRepo.findById(id);
    if (!rs) throw new NotFoundException(`Regional scheme ${id} not found`);

    const master = await this.masterRepo.findById(rs.master_scheme_id);
    if (!master) throw new NotFoundException(`Master scheme not found`);

    const masterBlocks: Block[] = master.blocks;
    const overrides = await this.overridesRepo.findByScheme(id);

    return this.resolverService.resolveDocument(masterBlocks, overrides, regionCode);
  }

  async upsertOverrides(id: string, dto: UpsertOverridesDto) {
    const rs = await this.regionalRepo.findById(id);
    if (!rs) throw new NotFoundException(`Regional scheme ${id} not found`);

    const changedBy = dto.changedBy ?? 'maker';
    const changedAt = new Date().toISOString();

    await this.knex.transaction(async (trx: Knex.Transaction) => {
      for (const op of dto.operations) {
        switch (op.operation) {
          case 'CELL_CHANGED':
            await this.overridesRepo.upsertCellChange({
              regionalSchemeId: id,
              blockId: op.blockId,
              rowId: op.rowId,
              cellId: op.cellId,
              prevValue: op.prevValue,
              currValue: op.currValue,
              changeSource: 'regional',
              changedBy,
              changedAt,
            }, trx);
            break;

          case 'ROW_ADDED':
          case 'ROW_REMOVED':
            await this.overridesRepo.insertRowOverride({
              regionalSchemeId: id,
              blockId: op.blockId,
              rowId: op.rowId!,
              overrideType: op.operation,
              currValue: op.currValue,
              changedBy,
              changedAt,
            }, trx);
            break;

          case 'BLOCK_ADDED':
          case 'BLOCK_REMOVED':
          case 'BLOCK_REORDERED':
            await this.overridesRepo.insertBlockOverride({
              regionalSchemeId: id,
              blockId: op.blockId,
              overrideType: op.operation,
              currValue: op.currValue,
              changedBy,
              changedAt,
            }, trx);
            break;

          case 'BLOCK_REGIONS_CHANGED':
            await this.overridesRepo.upsertRegionApplicability({
              regionalSchemeId: id,
              blockId: op.blockId,
              level: 'block',
              prevValue: op.prevValue,
              currValue: op.currValue,
              changedBy,
              changedAt,
            }, trx);
            break;

          case 'ROW_REGIONS_CHANGED':
            await this.overridesRepo.upsertRegionApplicability({
              regionalSchemeId: id,
              blockId: op.blockId,
              rowId: op.rowId,
              level: 'row',
              prevValue: op.prevValue,
              currValue: op.currValue,
              changedBy,
              changedAt,
            }, trx);
            break;
        }
      }
    });

    // Reload master blocks and all overrides for delta
    const master = await this.masterRepo.findById(rs.master_scheme_id);
    const masterBlocks: Block[] = master.blocks;
    const allOverrides = await this.overridesRepo.findByScheme(id);

    // Full unfiltered document for delta
    const resolvedBlocks = this.resolverService.resolveDocument(masterBlocks, allOverrides);

    // Load snapshot and compute delta
    const snapshot = await this.snapshotsRepo.findByScheme(id);
    let delta: any[] = [];

    if (snapshot) {
      const snapshotBlocks: Block[] = snapshot.resolved_blocks;
      delta = this.deltaEngine.computeDelta(resolvedBlocks, snapshotBlocks);

      await this.deltaLogsRepo.create({
        schemeId: id,
        schemeType: 'regional',
        snapshotId: snapshot.id,
        changes: delta,
        masterSchemeId: rs.master_scheme_id,
        regionalSchemeId: id,
        source: 'engine',
      });
    }

    await this.auditRepo.write({
      schemeId: id,
      schemeType: 'regional',
      actorName: changedBy,
      action: 'OVERRIDES_SAVED',
      payload: { operationCount: dto.operations.length },
    });

    await this.regionalOverrideDocumentsRepo.deleteByRegionalSchemeId(id);
    await this.regionalSchemeDocumentsRepo.deleteByRegionalSchemeId(id);

    return { resolvedBlocks, delta };
  }

  async getDelta(id: string) {
    const log = await this.deltaLogsRepo.findLatestByScheme(id);
    if (!log) return { changes: [] };
    return log;
  }

  async getDeltaSummary(id: string): Promise<{
    items: DeltaItem[];
    totalChanges: number;
    lastComputedAt: string;
    snapshotFrozenAt: string;
  }> {
    const deltaLogs = await this.deltaLogsRepo.findHistoryByScheme(id);
    if (deltaLogs.length === 0) {
      return {
        items: [],
        totalChanges: 0,
        lastComputedAt: new Date().toISOString(),
        snapshotFrozenAt: '',
      };
    }

    const overrides = await this.overridesRepo.findByScheme(id);
    const snapshot = await this.snapshotsRepo.findByScheme(id);

    const items = deltaLogs.flatMap((deltaLog) => {
      const changes: ChangeRecord[] = (deltaLog.changes ?? []).map(
        (change: ChangeRecord) => ({
          ...change,
          changedAt: deltaLog.computed_at,
          isUnsaved: false,
        }),
      );
      return this.deltaTransformer.transform(changes, overrides, false);
    });

    return {
      items,
      totalChanges: items.length,
      lastComputedAt: deltaLogs[0].computed_at,
      snapshotFrozenAt: snapshot?.frozen_at || '',
    };
  }

  async generatePdf(id: string, generatedBy = 'maker'): Promise<{
    jobId: string;
    pdfRecordId: string;
    status: string;
  }> {
    const scheme = await this.regionalRepo.findById(id);
    if (!scheme) throw new NotFoundException('Regional scheme not found');

    const pdfRecord = await this.generatedPdfsRepo.create({
      regionalSchemeId: id,
      letterNumber:     scheme.letter_number,
      generatedBy,
    });

    // Bull worker is responsible for calling markProcessing → generate → markSuccess/markFailed
    const jobId = `pdf-job-${pdfRecord.id}`;

    await this.auditRepo.write({
      schemeId:   id,
      schemeType: 'regional',
      actorName:  generatedBy,
      action:     'PDF_GENERATION_QUEUED',
      payload:    { pdfRecordId: pdfRecord.id },
    });

    return { jobId, pdfRecordId: pdfRecord.id, status: 'pending' };
  }

  async getPdfStatus(pdfRecordId: string): Promise<any> {
    const record = await this.generatedPdfsRepo.findById(pdfRecordId);
    if (!record) throw new NotFoundException('PDF record not found');
    return record;
  }

  async getPdfHistory(regionalSchemeId: string): Promise<any[]> {
    return this.generatedPdfsRepo.findByRegionalScheme(regionalSchemeId);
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
      regionCode: string;
    };
  }> {
    const scheme = await this.regionalRepo.findById(id);
    if (!scheme) throw new NotFoundException(`Regional scheme ${id} not found`);

    const summary = await this.getDeltaSummary(id);

    const master = await this.masterRepo.findById(scheme.master_scheme_id);
    const region = await this.regionalRepo.findRegionById(scheme.region_id);

    const grouped = new Map<string, {
      blockId: string;
      blockTitle: string;
      changes: DeltaItem[];
    }>();

    summary.items.forEach(item => {
      const key = item.sectionTitle;
      if (!grouped.has(key)) {
        grouped.set(key, {
          blockId: '',
          blockTitle: item.sectionTitle,
          changes: [],
        });
      }
      grouped.get(key)!.changes.push(item);
    });

    const deltaLog = await this.deltaLogsRepo.findLatestByScheme(id);
    if (deltaLog) {
      (deltaLog.changes as ChangeRecord[]).forEach(c => {
        const group = grouped.get(c.blockTitle);
        if (group && !group.blockId) group.blockId = c.blockId;
      });
    }

    const sections = [...grouped.values()].map(g => ({
      ...g,
      totalChanges: g.changes.length,
    }));

    return {
      sections,
      meta: {
        totalChanges: summary.totalChanges,
        lastComputedAt: summary.lastComputedAt,
        snapshotFrozenAt: summary.snapshotFrozenAt,
        cycleMonth: master?.cycle_month || '',
        letterNumber: scheme?.letter_number || '',
        regionCode: region?.code || '',
      },
    };
  }
}
