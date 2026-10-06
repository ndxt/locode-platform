import { OntologyUiError } from './i18n';
import { cardinalities, isSemanticId, label, record, type ModelEntry } from './model-graph';

export function addModelLink(model: ModelEntry, link: ModelEntry): ModelEntry {
  if (
    !Array.isArray(model.objects) ||
    !model.objects.every(record) ||
    (model.links !== undefined && (!Array.isArray(model.links) || !model.links.every(record)))
  )
    throw new OntologyUiError('modellink.addModelLink.invalidObjectOrRelationFormatCorrectItFirst');
  const links = (model.links ?? []) as ModelEntry[];
  if (!isSemanticId(link.id) || !label(link.displayName).trim())
    throw new OntologyUiError('modellink.addModelLink.enterAValidRelationIdAndBusinessName');
  if (links.some((item) => item.id === link.id))
    throw new OntologyUiError('modellink.addModelLink.theRelationIdAlreadyExists');
  if (!cardinalities.includes(label(link.cardinality)))
    throw new OntologyUiError('modellink.addModelLink.specifyTheRelationCardinality');
  for (const endpoint of [link.from, link.to])
    if (!label(endpoint) || model.objects.filter((item) => item.id === endpoint).length !== 1)
      throw new OntologyUiError('modellink.addModelLink.aRelationEndpointIsMissingOrAmbiguous');
  return { ...model, links: [...links, { ...link, source: { kind: 'manual' } }] };
}
