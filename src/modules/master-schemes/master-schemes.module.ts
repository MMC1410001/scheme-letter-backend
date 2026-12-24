import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { RepositoriesModule } from '../../repositories/repositories.module';
import { DeltaEngineService } from '../../services/delta-engine.service';
import { DeltaTransformerService } from '../../services/delta-transformer.service';
import { ResolverService } from '../../services/resolver.service';
import { MasterSchemesController } from './master-schemes.controller';
import { MasterSchemesService } from './master-schemes.service';

@Module({
  imports: [DatabaseModule, RepositoriesModule],
  controllers: [MasterSchemesController],
  providers: [
    MasterSchemesService,
    DeltaEngineService,
    DeltaTransformerService,
    ResolverService,
  ],
})
export class MasterSchemesModule {}
