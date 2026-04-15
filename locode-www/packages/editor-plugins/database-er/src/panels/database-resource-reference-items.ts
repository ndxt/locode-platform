import type {
  DatabaseResourceListItem,
  DatabaseResourceReferenceItem,
  DatabaseResourceSummary,
} from '../types';

export function buildDatabaseResourceReferenceItems(
  boundResources: DatabaseResourceListItem[],
  referenceableResources: DatabaseResourceSummary[],
): DatabaseResourceReferenceItem[] {
  const items: DatabaseResourceReferenceItem[] = [];
  const seenServiceIds = new Set<string>();

  for (const resource of boundResources) {
    if (seenServiceIds.has(resource.serviceId)) {
      continue;
    }
    seenServiceIds.add(resource.serviceId);
    items.push({
      ...resource,
      isBound: true,
      ...(resource.draftFileId ? { draftFileId: resource.draftFileId } : {}),
    });
  }

  for (const resource of referenceableResources) {
    if (seenServiceIds.has(resource.serviceId)) {
      continue;
    }
    seenServiceIds.add(resource.serviceId);
    items.push({
      ...resource,
      isBound: false,
    });
  }

  return items;
}

export function areServiceIdSelectionsEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const leftIds = new Set(left);
  if (leftIds.size !== right.length) {
    return false;
  }

  return right.every((serviceId) => leftIds.has(serviceId));
}

export function diffDatabaseResourceReferenceSelection(
  initialSelectedServiceIds: readonly string[],
  selectedServiceIds: readonly string[],
) {
  const initialIds = new Set(initialSelectedServiceIds);
  const selectedIds = new Set(selectedServiceIds);

  return {
    toBindServiceIds: selectedServiceIds.filter((serviceId) => !initialIds.has(serviceId)),
    toUnbindServiceIds: initialSelectedServiceIds.filter(
      (serviceId) => !selectedIds.has(serviceId),
    ),
  };
}
