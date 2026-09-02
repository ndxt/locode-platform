import type { ApplicationMapRelation } from '@shenbi/application-map';

export const APPLICATION_MAP_RELATION_COLORS: Readonly<Record<ApplicationMapRelation, string>> = {
  contains: '#94a3b8',
  routes: '#3b82f6',
  navigates: '#64748b',
  opens: '#db2777',
  embeds: '#0f766e',
  calls: '#8b5cf6',
  custom: '#64748b',
};
