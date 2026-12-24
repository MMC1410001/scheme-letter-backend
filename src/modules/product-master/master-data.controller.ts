import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProductMasterService } from './product-master.service';

@ApiTags('master-data')
@Controller('master-data')
export class MasterDataController {
  constructor(private readonly service: ProductMasterService) {}

  @Get('regions')
  @ApiOperation({ summary: 'Region tree/source rows for scheme generation' })
  @ApiOkResponse({ description: 'Array of active regions' })
  getRegions() {
    return this.service.getRegions();
  }

  @Get('products')
  @ApiOperation({ summary: 'Product master tree grouped by category, with product types' })
  @ApiOkResponse({ description: '{ types, categories: [{ ..., products: [] }] }' })
  getProducts() {
    return this.service.getProductTree();
  }
}
