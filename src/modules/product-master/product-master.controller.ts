import {
  Controller, Get, Post, Patch, Body, Param, Query,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiParam, ApiBody, ApiOkResponse, ApiCreatedResponse, ApiQuery,
} from '@nestjs/swagger';
import { ProductMasterService } from './product-master.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { CreateProductDto, UpdateSkuDto } from './dto/create-product.dto';
import { CreateRegionDto } from './dto/create-region.dto';
import { UpdateRegionDto } from './dto/update-region.dto';

@ApiTags('product-master')
@Controller('product-master')
export class ProductMasterController {
  constructor(private readonly service: ProductMasterService) {}

  @Get('types')
  @ApiOperation({ summary: 'List all active product types' })
  @ApiOkResponse({ description: 'Array of product_types rows' })
  getTypes() {
    return this.service.getTypes();
  }

  @Get('super-categories')
  @ApiOperation({ summary: 'List all active super-categories ordered by display_order' })
  @ApiOkResponse({ description: 'Array of super_categories rows' })
  getSuperCategories() {
    return this.service.getSuperCategories();
  }

  @Get('categories/with-super')
  @ApiOperation({ summary: 'List all active product categories with their parent super-category' })
  @ApiOkResponse({ description: 'Array of product_categories joined with super_categories' })
  getCategoriesWithSuper() {
    return this.service.getCategoriesWithSuper();
  }

  @Get('categories')
  @ApiOperation({ summary: 'List all active product categories' })
  @ApiOkResponse({ description: 'Array of product_categories rows' })
  getCategories() {
    return this.service.getCategories();
  }

  @Get('regions/hierarchy')
  @ApiOperation({ summary: 'List all active regions enriched with their parent zone' })
  @ApiOkResponse({ description: 'Array of regions rows with zone_id, zone_code, zone_name' })
  getRegionsWithHierarchy() {
    return this.service.getRegionsWithHierarchy();
  }

  @Get('regions')
  @ApiOperation({ summary: 'List all active regions' })
  @ApiOkResponse({ description: 'Array of regions rows' })
  getRegions() {
    return this.service.getRegions();
  }

  @Get('categories/:categoryId/products')
  @ApiOperation({ summary: 'List all active products for a category' })
  @ApiParam({ name: 'categoryId', format: 'uuid' })
  @ApiOkResponse({ description: 'Array of products rows' })
  getProductsByCategory(@Param('categoryId') categoryId: string) {
    return this.service.getProductsByCategory(categoryId);
  }

  @Post('types')
  @ApiOperation({ summary: 'Create a product type' })
  @ApiBody({ schema: { properties: { name: { type: 'string', example: 'Interior' } } } })
  @ApiCreatedResponse({ description: 'Newly created product_type row' })
  createType(@Body() body: { name: string }) {
    return this.service.createType(body);
  }

  @Post('categories')
  @ApiOperation({ summary: 'Create a product category' })
  @ApiBody({ type: CreateCategoryDto })
  @ApiCreatedResponse({ description: 'Newly created product_category row' })
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.service.createCategory(dto);
  }

  @Post('products')
  @ApiOperation({ summary: 'Create a product and assign it to a category' })
  @ApiBody({ type: CreateProductDto })
  @ApiCreatedResponse({ description: 'Newly created product row' })
  createProduct(@Body() dto: CreateProductDto) {
    return this.service.createProduct(dto);
  }

  @Post('regions')
  @ApiOperation({
    summary: 'Create a zone, region, or depot in the region hierarchy',
    description:
      'Use level=zone for top-level zones, level=region with parentId=<zoneId>, and level=depot with parentId=<regionId>.',
  })
  @ApiBody({ type: CreateRegionDto })
  @ApiCreatedResponse({ description: 'Newly created regions row' })
  createRegion(@Body() dto: CreateRegionDto) {
    return this.service.createRegion(dto);
  }

  @Get('products/sku/:sku')
  @ApiOperation({ summary: 'Look up a product by its exact SKU code' })
  @ApiParam({ name: 'sku', example: 'BOPLL001' })
  @ApiOkResponse({ description: 'Matching product row' })
  getProductBySku(@Param('sku') sku: string) {
    return this.service.getProductBySku(sku);
  }

  @Get('products/code/:code')
  @ApiOperation({ summary: 'List all products sharing a 6-character product code (first 6 chars of SKU)' })
  @ApiParam({ name: 'code', example: 'BOPLL0' })
  @ApiOkResponse({ description: 'Array of matching product rows' })
  getProductsByCode(@Param('code') code: string) {
    return this.service.getProductsByCode(code);
  }

  @Patch('products/:id/sku')
  @ApiOperation({ summary: 'Set or update the SKU on an existing product' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateSkuDto })
  @ApiOkResponse({ description: 'Updated product row' })
  updateProductSku(@Param('id') id: string, @Body() dto: UpdateSkuDto) {
    return this.service.updateProductSku(id, dto);
  }

  @Patch('products/:id/deactivate')
  @ApiOperation({ summary: 'Soft-deactivate a product (sets active = false)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated product row with active = false' })
  deactivateProduct(@Param('id') id: string) {
    return this.service.deactivateProduct(id);
  }

  // --- Zones ---

  @Get('zones')
  @ApiOperation({ summary: 'List all active zones' })
  @ApiOkResponse({ description: 'Array of zone rows' })
  getZones() {
    return this.service.getZones();
  }

  @Get('zones/:id')
  @ApiOperation({ summary: 'Get a zone by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Zone row' })
  getZoneById(@Param('id') id: string) {
    return this.service.getZoneById(id);
  }

  @Patch('zones/:id')
  @ApiOperation({ summary: 'Update a zone name or code' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateRegionDto })
  @ApiOkResponse({ description: 'Updated zone row' })
  updateZone(@Param('id') id: string, @Body() dto: UpdateRegionDto) {
    return this.service.updateZone(id, dto);
  }

  @Patch('zones/:id/deactivate')
  @ApiOperation({ summary: 'Soft-deactivate a zone (sets active = false)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated zone row with active = false' })
  deactivateZone(@Param('id') id: string) {
    return this.service.deactivateZone(id);
  }

  // --- Regions (level = region) ---

  @Get('regions/:id')
  @ApiOperation({ summary: 'Get a region by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Region row' })
  getRegionById(@Param('id') id: string) {
    return this.service.getRegionLevelById(id);
  }

  @Patch('regions/:id')
  @ApiOperation({ summary: 'Update a region name or code' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateRegionDto })
  @ApiOkResponse({ description: 'Updated region row' })
  updateRegion(@Param('id') id: string, @Body() dto: UpdateRegionDto) {
    return this.service.updateRegionLevel(id, dto);
  }

  @Patch('regions/:id/deactivate')
  @ApiOperation({ summary: 'Soft-deactivate a region (sets active = false)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated region row with active = false' })
  deactivateRegion(@Param('id') id: string) {
    return this.service.deactivateRegionLevel(id);
  }

  // --- Depots ---

  @Get('depots')
  @ApiOperation({ summary: 'List all active depots, optionally filtered by parent region' })
  @ApiQuery({ name: 'regionId', required: false, format: 'uuid' })
  @ApiOkResponse({ description: 'Array of depot rows' })
  getDepots(@Query('regionId') regionId?: string) {
    return this.service.getDepots(regionId);
  }

  @Get('depots/:id')
  @ApiOperation({ summary: 'Get a depot by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Depot row' })
  getDepotById(@Param('id') id: string) {
    return this.service.getDepotById(id);
  }

  @Patch('depots/:id')
  @ApiOperation({ summary: 'Update a depot name or code' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateRegionDto })
  @ApiOkResponse({ description: 'Updated depot row' })
  updateDepot(@Param('id') id: string, @Body() dto: UpdateRegionDto) {
    return this.service.updateDepot(id, dto);
  }

  @Patch('depots/:id/deactivate')
  @ApiOperation({ summary: 'Soft-deactivate a depot (sets active = false)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated depot row with active = false' })
  deactivateDepot(@Param('id') id: string) {
    return this.service.deactivateDepot(id);
  }
}
