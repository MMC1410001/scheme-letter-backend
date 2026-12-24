import { Module } from '@nestjs/common';
import { RepositoriesModule } from '../../repositories/repositories.module';
import { LetterTemplatesController } from './letter-templates.controller';
import { LetterTemplatesService } from './letter-templates.service';

@Module({
  imports: [RepositoriesModule],
  controllers: [LetterTemplatesController],
  providers: [LetterTemplatesService],
})
export class LetterTemplatesModule {}
