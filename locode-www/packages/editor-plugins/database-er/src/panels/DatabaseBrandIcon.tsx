import React from 'react';
import {
  resolveDatabaseBrandMeta,
  type DatabaseBrandIconKind,
  type DatabaseBrandResolutionInput,
} from './database-resource-branding';

export interface DatabaseBrandIconProps extends DatabaseBrandResolutionInput {
  className?: string;
  decorative?: boolean;
  title?: string;
}

const DATABASE_BRAND_LOGOS: Partial<Record<DatabaseBrandIconKind, string>> = {
  access: new URL('../assets/database-brands/access.svg', import.meta.url).href,
  clickhouse: new URL('../assets/database-brands/clickhouse.svg', import.meta.url).href,
  db2: new URL('../assets/database-brands/db2.svg', import.meta.url).href,
  dm: new URL('../assets/database-brands/dm.png', import.meta.url).href,
  gbase: new URL('../assets/database-brands/gbase.png', import.meta.url).href,
  kingbase: new URL('../assets/database-brands/kingbase.png', import.meta.url).href,
  mysql: new URL('../assets/database-brands/mysql.svg', import.meta.url).href,
  oracle: new URL('../assets/database-brands/oracle.svg', import.meta.url).href,
  postgresql: new URL('../assets/database-brands/postgresql.svg', import.meta.url).href,
  shentong: new URL('../assets/database-brands/shentong.png', import.meta.url).href,
  sqlite: new URL('../assets/database-brands/sqlite.svg', import.meta.url).href,
  sqlserver: new URL('../assets/database-brands/sqlserver.svg', import.meta.url).href,
};

export function DatabaseBrandIcon({
  className,
  decorative = false,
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
      title={decorative ? undefined : accessibleTitle}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : accessibleTitle}
    >
      <DatabaseBrandGlyph kind={meta.icon} label={accessibleTitle} />
    </span>
  );
}

function DatabaseBrandGlyph({ kind, label }: { kind: DatabaseBrandIconKind; label: string }) {
  const logoSrc = DATABASE_BRAND_LOGOS[kind];

  if (logoSrc) {
    return (
      <img alt="" aria-hidden="true" className="database-sidebar__database-glyph" src={logoSrc} />
    );
  }

  return <GenericDatabaseGlyph label={label} />;
}

function GenericDatabaseGlyph({ label }: { label: string }) {
  return (
    <svg
      aria-hidden="true"
      className="database-sidebar__database-glyph"
      focusable="false"
      viewBox="0 0 24 24"
    >
      <title>{label}</title>
      <path
        d="M5.5 7.5c0-1.4 2.9-2.5 6.5-2.5s6.5 1.1 6.5 2.5v9c0 1.4-2.9 2.5-6.5 2.5s-6.5-1.1-6.5-2.5v-9Z"
        fill="currentColor"
        opacity="0.14"
      />
      <path
        d="M5.5 7.5c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5M5.5 12c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5M5.5 7.5v9c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-9"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.55"
      />
    </svg>
  );
}
