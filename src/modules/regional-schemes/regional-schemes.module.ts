import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { RepositoriesModule } from '../../repositories/repositories.module';
import { ResolverService } from '../../services/resolver.service';
import { DeltaEngineService } from '../../services/delta-engine.service';
import { DeltaTransformerService } from '../../services/delta-transformer.service';
import { RegionalSchemesController } from './regional-schemes.controller';
import { RegionalSchemesService } from './regional-schemes.service';

@Module({
  imports: [DatabaseModule, RepositoriesModule],
  controllers: [RegionalSchemesController],
  providers: [RegionalSchemesService, ResolverService, DeltaEngineService, DeltaTransformerService],
})
export class RegionalSchemesModule {}
