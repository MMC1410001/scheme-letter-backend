import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RepositoriesModule } from './repositories/repositories.module';
import { MasterSchemesModule } from './modules/master-schemes/master-schemes.module';
import { RegionalSchemesModule } from './modules/regional-schemes/regional-schemes.module';
import { ProductMasterModule } from './modules/product-master/product-master.module';
import { LetterTemplatesModule } from './modules/letter-templates/letter-templates.module';
import { HealthModule } from './modules/health/health.module';
import { SchemeCyclesModule } from './modules/scheme-cycles/scheme-cycles.module';
import { BlockDefinitionsModule } from './modules/block-definitions/block-definitions.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    RepositoriesModule,
    MasterSchemesModule,
    RegionalSchemesModule,
    ProductMasterModule,
    LetterTemplatesModule,
    HealthModule,
    SchemeCyclesModule,
    BlockDefinitionsModule,
  ],
})
export class AppModule {}
