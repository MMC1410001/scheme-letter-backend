import type { Knex } from 'knex';

export async function seed(knex: Knex): Promise<void> {
  // 1. Find the latest master scheme to extract sections from
  const latestMaster = await knex('master_schemes')
    .where({ active: true })
    .orderBy('created_at', 'desc')
    .first();

  if (!latestMaster) {
    console.warn('No master schemes found to derive template from. Please ensure you have imported or created at least one master scheme.');
    return;
  }

  console.log(`Extracting template sections from master scheme: ${latestMaster.display_name} (${latestMaster.id})`);

  // 2. Extract sections from blocks
  const blocks = Array.isArray(latestMaster.blocks) 
    ? latestMaster.blocks 
    : (typeof latestMaster.blocks === 'string' ? JSON.parse(latestMaster.blocks) : []);

  const sections = (blocks || []).map((block: any, index: number) => {
    // If block has frontendSection, use it as the template section definition
    if (block.config?.frontendSection) {
      return {
        ...block.config.frontendSection,
        order: index
      };
    }
    
    // Fallback mapping if frontendSection metadata is missing
    return {
      id: block.blockId || `section-${index}`,
      type: 'composite-preset',
      title: block.title,
      order: index,
      config: {
        blocks: block.config?.blocks || []
      }
    };
  });

  const templateId = 'tpl-march-up-central';
  const templateName = 'March UP style';

  // 3. Upsert the template into letter_templates
  await knex('letter_templates')
    .insert({
      id: templateId,
      name: templateName,
      description: 'Canonical March UP reference template.',
      sections: JSON.stringify(sections),
      active: true,
      created_by: 'system'
    })
    .onConflict('id')
    .merge();

  console.log(`Upserted template: ${templateName} (${templateId}) with ${sections.length} sections.`);

  // 4. Map all master schemes to this template
  const updatedMasters = await knex('master_schemes')
    .update({ template_id: templateId });

  console.log(`Updated ${updatedMasters} master schemes to point to template ID ${templateId}.`);

  // 5. Map all regional override documents to this template
  // This ensures regional views resolve correctly against the template ID
  const updatedOverrides = await knex('regional_override_documents')
    .update({ letter_template_id: templateId });

  console.log(`Updated ${updatedOverrides} regional override documents to point to template ID ${templateId}.`);
  
  console.log('Seed completed successfully.');
}
