import { Injectable, NotFoundException } from '@nestjs/common';
import { BlockDefinitionsRepository } from '../../repositories/block-definitions.repository';
import { CreateBlockDefinitionDto } from './dto/create-block-definition.dto';
import { UpdateBlockDefinitionDto } from './dto/update-block-definition.dto';

@Injectable()
export class BlockDefinitionsService {
  constructor(
    private readonly blockDefinitionsRepository: BlockDefinitionsRepository,
  ) {}

  async findAll() {
    return this.blockDefinitionsRepository.findAll();
  }

  async findByType(blockType: string) {
    const def = await this.blockDefinitionsRepository.findByType(blockType);
    if (!def) throw new NotFoundException(`Block type '${blockType}' not found`);
    return def;
  }

  async create(dto: CreateBlockDefinitionDto) {
    return this.blockDefinitionsRepository.create({
      blockType:    dto.blockType,
      label:        dto.label,
      description:  dto.description,
      schemaConfig: dto.schemaConfig,
      isSystem:     false,
    });
  }

  async update(id: string, dto: UpdateBlockDefinitionDto) {
    const existing = await this.blockDefinitionsRepository.findById(id);
    if (!existing) throw new NotFoundException('Block definition not found');
    const updated = await this.blockDefinitionsRepository.update(id, dto.schemaConfig);
    if (!updated) throw new NotFoundException('Cannot update a system block definition');
    return updated;
  }

  async deactivate(id: string) {
    const existing = await this.blockDefinitionsRepository.findById(id);
    if (!existing) throw new NotFoundException('Block definition not found');
    await this.blockDefinitionsRepository.deactivate(id);
    return { success: true };
  }
}
