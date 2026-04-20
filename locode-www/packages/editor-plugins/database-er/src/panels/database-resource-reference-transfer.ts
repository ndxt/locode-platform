export function appendUniqueServiceIds(
  current: readonly string[],
  additions: readonly string[],
): string[] {
  if (additions.length === 0) {
    return [...current];
  }

  const next = [...current];
  for (const serviceId of additions) {
    if (!next.includes(serviceId)) {
      next.push(serviceId);
    }
  }
  return next;
}

export function removeServiceIds(
  current: readonly string[],
  removals: readonly string[],
): string[] {
  if (removals.length === 0) {
    return [...current];
  }

  const removalSet = new Set(removals);
  return current.filter((serviceId) => !removalSet.has(serviceId));
}

export function reorderServiceIds(
  current: readonly string[],
  activeId: string,
  overId: string | undefined,
): string[] {
  if (!overId || activeId === overId) {
    return [...current];
  }

  const activeIndex = current.indexOf(activeId);
  const overIndex = current.indexOf(overId);
  if (activeIndex < 0 || overIndex < 0) {
    return [...current];
  }

  const next = [...current];
  const [activeItem] = next.splice(activeIndex, 1);
  if (!activeItem) {
    return [...current];
  }

  next.splice(overIndex, 0, activeItem);
  return next;
}
