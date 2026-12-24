import { Module } from '@nestjs/common';
import { RepositoriesModule } from '../../repositories/repositories.module';
import { BlockDefinitionsController } from './block-definitions.controller';
import { BlockDefinitionsService } from './block-definitions.service';

@Module({
  imports: [RepositoriesModule],
  controllers: [BlockDefinitionsController],
  providers: [BlockDefinitionsService],
})
export class BlockDefinitionsModule {}
