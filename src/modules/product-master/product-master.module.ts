import { Module } from '@nestjs/common';
import { RepositoriesModule } from '../../repositories/repositories.module';
import { MasterDataController } from './master-data.controller';
import { ProductMasterController } from './product-master.controller';
import { ProductMasterService } from './product-master.service';

@Module({
  imports: [RepositoriesModule],
  controllers: [ProductMasterController, MasterDataController],
  providers: [ProductMasterService],
})
export class ProductMasterModule {}
