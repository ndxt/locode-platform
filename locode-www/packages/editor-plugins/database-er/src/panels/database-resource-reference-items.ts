import type {
  DatabaseResourceListItem,
  DatabaseResourceReferenceItem,
  DatabaseResourceSummary,
} from '../types';
import { deriveDatabaseResourceReferenceDisplayFields } from './database-resource-reference-display';

export function buildDatabaseResourceReferenceItems(
  boundResources: DatabaseResourceListItem[],
  referenceableResources: DatabaseResourceSummary[],
): DatabaseResourceReferenceItem[] {
  const boundServiceIds = new Set(boundResources.map((resource) => resource.serviceId));
  const seenServiceIds = new Set<string>();
  const items: DatabaseResourceReferenceItem[] = [];

  for (const resource of referenceableResources) {
    if (boundServiceIds.has(resource.serviceId) || seenServiceIds.has(resource.serviceId)) {
      continue;
    }

    seenServiceIds.add(resource.serviceId);
    items.push({
      ...resource,
      ...deriveDatabaseResourceReferenceDisplayFields(resource),
    });
  }

  return items;
}
