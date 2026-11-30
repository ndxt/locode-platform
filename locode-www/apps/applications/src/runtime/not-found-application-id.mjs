// This self-contained function is also embedded in the static runtime 404 page.
export function readRuntimeApplicationId(location, publicBase) {
  const base = new URL(publicBase, 'http://localhost').pathname.replace(/\/+$/, '');
  if (!location.pathname.startsWith(base + '/')) return undefined;
  const firstSegment = location.pathname.slice(base.length + 1).split('/', 1)[0];
  try {
    const id = decodeURIComponent(firstSegment);
    const reserved =
      /^(?:app|apps|application|applications|page|pages|helpdoc|docs|documents|swagger|assets|vendor)$/i;
    if (!id.trim() || /[./\\\p{Cc}]/u.test(id) || reserved.test(id)) return undefined;
    return id;
  } catch {
    return undefined;
  }
}
