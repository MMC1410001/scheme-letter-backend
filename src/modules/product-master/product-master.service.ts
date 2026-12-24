import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ProductMasterRepository } from '../../repositories/product-master.repository';
import { SuperCategoriesRepository } from '../../repositories/super-categories.repository';
import { ZonesStatesRepository } from '../../repositories/zones-states.repository';
import { CreateCategoryDto } from './dto/create-category.dto';
import { CreateProductDto, UpdateSkuDto } from './dto/create-product.dto';
import { CreateRegionDto } from './dto/create-region.dto';
import { UpdateRegionDto } from './dto/update-region.dto';

@Injectable()
export class ProductMasterService {
  constructor(
    private readonly repo: ProductMasterRepository,
    private readonly superCategoriesRepo: SuperCategoriesRepository,
    private readonly zonesStatesRepo: ZonesStatesRepository,
  ) {}

  getTypes() {
    return this.repo.getTypes();
  }

  getCategories() {
    return this.repo.getCategories();
  }

  getRegions() {
    return this.repo.getRegions();
  }

  getProductsByCategory(categoryId: string) {
    return this.repo.getProductsByCategory(categoryId);
  }

  async getProductTree() {
    const [types, categories, products] = await Promise.all([
      this.repo.getTypes(),
      this.repo.getCategories(),
      this.repo.getProducts(),
    ]);

    return {
      types,
      categories: categories.map((category) => ({
        ...category,
        products: products.filter((product) => product.category_id === category.id),
      })),
    };
  }

  createType(dto: { name: string }) {
    return this.repo.createType(dto.name);
  }

  createCategory(dto: CreateCategoryDto) {
    return this.repo.createCategory(dto.name);
  }

  createProduct(dto: CreateProductDto) {
    return this.repo.createProduct({ name: dto.name, categoryId: dto.categoryId, sku: dto.sku });
  }

  async updateProductSku(id: string, dto: UpdateSkuDto) {
    const product = await this.repo.getProductById(id);
    if (!product) throw new NotFoundException(`Product ${id} not found`);
    return this.repo.updateSku(id, dto.sku);
  }

  async getProductBySku(sku: string) {
    const product = await this.repo.findBySku(sku);
    if (!product) throw new NotFoundException(`Product with SKU ${sku} not found`);
    return product;
  }

  getProductsByCode(productCode: string) {
    return this.repo.findByProductCode(productCode);
  }

  async createRegion(dto: CreateRegionDto) {
    await this.validateRegionParent(dto.level, dto.parentId);
    return this.repo.createRegion({
      name: dto.name.trim(),
      code: this.normalizeRegionCode(dto.code || dto.name),
      level: dto.level,
      parentId: dto.parentId,
      createdBy: dto.createdBy,
    });
  }

  private async validateRegionParent(
    level: 'zone' | 'region' | 'depot',
    parentId?: string,
  ): Promise<void> {
    // zone may optionally nest under another zone
    if (level === 'zone') {
      if (!parentId) return;
      await this.assertParentLevel(parentId, 'zone', 'A zone can only be nested under another zone');
      return;
    }

    const requiredParent: Record<string, 'zone' | 'region'> = { region: 'zone', depot: 'region' };
    const parentLevel = requiredParent[level];
    if (!parentId) throw new BadRequestException(`A ${level} must have a ${parentLevel} parentId`);
    await this.assertParentLevel(parentId, parentLevel, `A ${level} parent must be a ${parentLevel}`);
  }

  private async assertParentLevel(parentId: string, expectedLevel: string, message: string): Promise<void> {
    const parent = await this.repo.getRegionById(parentId);
    if (!parent) throw new NotFoundException(`Parent ${expectedLevel} ${parentId} not found`);
    if (parent.level !== expectedLevel) throw new BadRequestException(message);
  }

  getSuperCategories() {
    return this.superCategoriesRepo.findAll();
  }

  getCategoriesWithSuper() {
    return this.superCategoriesRepo.getCategoriesWithSuperCat();
  }

  getRegionsWithHierarchy() {
    return this.zonesStatesRepo.getFullHierarchy();
  }

  deactivateProduct(id: string) {
    return this.repo.deactivateProduct(id);
  }

  // --- Zones ---

  getZones() {
    return this.zonesStatesRepo.getZones();
  }

  async getZoneById(id: string) {
    const row = await this.repo.getRegionById(id);
    if (!row || row.level !== 'zone') throw new NotFoundException(`Zone ${id} not found`);
    return row;
  }

  async updateZone(id: string, dto: UpdateRegionDto) {
    await this.getZoneById(id);
    return this.repo.updateRegion(id, this.buildUpdateData(dto));
  }

  async deactivateZone(id: string) {
    await this.getZoneById(id);
    return this.repo.deactivateRegion(id);
  }

  // --- Regions (level = region) ---

  getRegionsByZone(zoneId?: string) {
    return this.zonesStatesRepo.getRegions(zoneId);
  }

  async getRegionLevelById(id: string) {
    const row = await this.repo.getRegionById(id);
    if (!row || row.level !== 'region') throw new NotFoundException(`Region ${id} not found`);
    return row;
  }

  async updateRegionLevel(id: string, dto: UpdateRegionDto) {
    await this.getRegionLevelById(id);
    return this.repo.updateRegion(id, this.buildUpdateData(dto));
  }

  async deactivateRegionLevel(id: string) {
    await this.getRegionLevelById(id);
    return this.repo.deactivateRegion(id);
  }

  // --- Depots ---

  getDepots(regionId?: string) {
    return this.zonesStatesRepo.getDepots(regionId);
  }

  async getDepotById(id: string) {
    const row = await this.repo.getRegionById(id);
    if (!row || row.level !== 'depot') throw new NotFoundException(`Depot ${id} not found`);
    return row;
  }

  async updateDepot(id: string, dto: UpdateRegionDto) {
    await this.getDepotById(id);
    return this.repo.updateRegion(id, this.buildUpdateData(dto));
  }

  async deactivateDepot(id: string) {
    await this.getDepotById(id);
    return this.repo.deactivateRegion(id);
  }

  private buildUpdateData(dto: UpdateRegionDto): { name?: string; code?: string; updated_by?: string } {
    const data: { name?: string; code?: string; updated_by?: string } = {};
    if (dto.name) data.name = dto.name.trim();
    if (dto.code) data.code = this.normalizeRegionCode(dto.code);
    if (dto.updatedBy) data.updated_by = dto.updatedBy;
    return data;
  }

  private normalizeRegionCode(value: string) {
    return value
      .trim()
      .toUpperCase()
      .replaceAll(/[^A-Z0-9]+/g, '_')
      .replaceAll(/^_+|_+$/g, '');
  }
}
