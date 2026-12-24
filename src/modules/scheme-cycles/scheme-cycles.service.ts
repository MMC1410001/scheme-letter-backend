import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { SchemeCyclesRepository } from '../../repositories/scheme-cycles.repository';
import { MasterSchemesRepository } from '../../repositories/master-schemes.repository';
import { CreateCycleDto } from './dto/create-cycle.dto';

@Injectable()
export class SchemeCyclesService {
  constructor(
    private readonly schemeCyclesRepository: SchemeCyclesRepository,
    private readonly masterSchemesRepository: MasterSchemesRepository,
  ) {}

  async findAll() {
    return this.schemeCyclesRepository.findAll();
  }

  async findById(id: string) {
    const cycle = await this.schemeCyclesRepository.findById(id);
    if (!cycle) throw new NotFoundException('Cycle not found');
    return cycle;
  }

  async create(dto: CreateCycleDto) {
    const existing = await this.schemeCyclesRepository.findByCycleMonth(dto.cycleMonth);
    if (existing) {
      throw new ConflictException(`Cycle for ${dto.cycleMonth} already exists`);
    }
    return this.schemeCyclesRepository.create({
      cycleMonth: dto.cycleMonth,
      month:      dto.month,
      year:       dto.year,
      startDate:  dto.startDate,
      endDate:    dto.endDate,
    });
  }

  async finalise(id: string) {
    const canFinalise = await this.schemeCyclesRepository.isFinalisable(id);
    if (!canFinalise) {
      throw new BadRequestException(
        'Cannot finalise: not all regional PDFs have been generated successfully',
      );
    }

    // Create master_snapshot if one does not already exist
    const masterScheme = await this.masterSchemesRepository.findByCycleId(id);
    if (masterScheme && !masterScheme.snapshot_id) {
      await this.masterSchemesRepository.createSnapshot(
        masterScheme.id,
        masterScheme.blocks,
      );
    }

    return this.schemeCyclesRepository.updateStatus(id, 'finalised');
  }
}
