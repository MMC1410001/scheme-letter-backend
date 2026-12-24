import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { MasterSchemesRepository } from './master-schemes.repository';
import { RegionalSchemesRepository } from './regional-schemes.repository';
import { RegionalOverridesRepository } from './regional-overrides.repository';
import { RegionalSnapshotsRepository } from './regional-snapshots.repository';
import { DeltaLogsRepository } from './delta-logs.repository';
import { AuditLogsRepository } from './audit-logs.repository';
import { ProductMasterRepository } from './product-master.repository';
import { LetterTemplatesRepository } from './letter-templates.repository';
import { RegionalOverrideDocumentsRepository } from './regional-override-documents.repository';
import { RegionalSchemeDocumentsRepository } from './regional-scheme-documents.repository';
import { BlockDefinitionsRepository } from './block-definitions.repository';
import { SchemeCyclesRepository } from './scheme-cycles.repository';
import { GeneratedPdfsRepository } from './generated-pdfs.repository';
import { ZonesStatesRepository } from './zones-states.repository';
import { SuperCategoriesRepository } from './super-categories.repository';

const repositories = [
  MasterSchemesRepository,
  RegionalSchemesRepository,
  RegionalOverridesRepository,
  RegionalSnapshotsRepository,
  DeltaLogsRepository,
  AuditLogsRepository,
  ProductMasterRepository,
  LetterTemplatesRepository,
  RegionalOverrideDocumentsRepository,
  RegionalSchemeDocumentsRepository,
  BlockDefinitionsRepository,
  SchemeCyclesRepository,
  GeneratedPdfsRepository,
  ZonesStatesRepository,
  SuperCategoriesRepository,
];

@Module({
  imports: [DatabaseModule],
  providers: repositories,
  exports: repositories,
})
export class RepositoriesModule {}
