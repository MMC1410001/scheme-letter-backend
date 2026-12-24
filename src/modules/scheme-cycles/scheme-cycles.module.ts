import { Module } from '@nestjs/common';
import { RepositoriesModule } from '../../repositories/repositories.module';
import { SchemeCyclesController } from './scheme-cycles.controller';
import { SchemeCyclesService } from './scheme-cycles.service';

@Module({
  imports: [RepositoriesModule],
  controllers: [SchemeCyclesController],
  providers: [SchemeCyclesService],
})
export class SchemeCyclesModule {}
