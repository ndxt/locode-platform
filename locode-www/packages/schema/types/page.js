export function resolvePageSchemaSurface(schema, preferred) {
  if (schema?.surface === 'mobile' || schema?.surface === 'page') {
    return schema.surface;
  }
  if (preferred === 'mobile' || preferred === 'page') {
    return preferred;
  }

  const viewport = schema?.viewport;
  if (
    viewport?.mode === 'content' &&
    viewport.widthMode === 'fixed' &&
    typeof viewport.width === 'number' &&
    Number.isFinite(viewport.width) &&
    viewport.width > 0 &&
    viewport.width <= 430
  ) {
    return 'mobile';
  }

  return 'page';
}
