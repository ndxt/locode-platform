import React from 'react';
import type { BackendDatabaseType } from '../types';
import {
  resolveDatabaseBrandMeta,
  type DatabaseBrandResolutionInput,
} from './database-resource-branding';

export interface DatabaseBrandIconProps extends DatabaseBrandResolutionInput {
  className?: string;
  title?: string;
}

export function DatabaseBrandIcon({
  className,
  serviceUrl,
  dbtype,
  title,
}: DatabaseBrandIconProps) {
  const { meta } = resolveDatabaseBrandMeta({ serviceUrl, dbtype });
  const accessibleTitle = title ?? meta.label;

  return (
    <span
      className={className}
      style={{
        backgroundColor: meta.background,
        color: meta.color,
        borderColor: meta.borderColor,
      }}
      title={accessibleTitle}
      aria-label={accessibleTitle}
    >
      <span>{meta.abbr}</span>
    </span>
  );
}
