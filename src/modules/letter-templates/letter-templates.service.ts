import { Injectable, NotFoundException } from '@nestjs/common';
import { LetterTemplatesRepository } from '../../repositories/letter-templates.repository';
import {
  CloneLetterTemplateDto,
  RenameLetterTemplateDto,
  SaveLetterTemplateDto,
} from './dto/letter-template.dto';

@Injectable()
export class LetterTemplatesService {
  constructor(private readonly templatesRepo: LetterTemplatesRepository) {}

  findAll() {
    return this.templatesRepo.findAll();
  }

  async findById(id: string) {
    const template = await this.templatesRepo.findById(id);
    if (!template) throw new NotFoundException(`Letter template ${id} not found`);
    return template;
  }

  save(dto: SaveLetterTemplateDto) {
    return this.templatesRepo.save({
      id: dto.id,
      name: dto.name,
      description: dto.description,
      sections: dto.sections,
      createdBy: dto.createdBy,
    });
  }

  async rename(id: string, dto: RenameLetterTemplateDto) {
    const updated = await this.templatesRepo.rename(id, dto.name);
    if (!updated) throw new NotFoundException(`Letter template ${id} not found`);
    return updated;
  }

  async clone(id: string, dto: CloneLetterTemplateDto) {
    const created = await this.templatesRepo.clone(id, dto.name, dto.createdBy);
    if (!created) throw new NotFoundException(`Letter template ${id} not found`);
    return created;
  }

  delete(id: string) {
    return this.templatesRepo.delete(id);
  }
}
