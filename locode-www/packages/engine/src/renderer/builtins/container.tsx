import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

const QUERY_CONTAINER_CLASS = 'shenbi-query-conditions';

// Kept with the shared builtin so editor, preview, and application hosts use the same rules.
// Descendant Form.Items include the optional column wrappers used by statistical queries.
const QUERY_CONTAINER_CSS = `
.shenbi-query-conditions {
  display: grid;
  width: 100%;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 8px 12px;
  align-items: end;
}
.shenbi-query-conditions > * {
  min-width: 0;
}
.shenbi-query-conditions .ant-form-item {
  margin-bottom: 0;
  margin-inline-end: 0;
  min-width: 0;
  --ant-form-vertical-label-padding: 0;
}
.shenbi-query-conditions .ant-form-item .ant-form-item-label {
  padding: 0;
}
`;

export interface ContainerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'style'> {
  children?: ReactNode;
  variant?: 'default' | 'query';
  direction?: CSSProperties['flexDirection'];
  gap?: number;
  wrap?: CSSProperties['flexWrap'];
  style?: CSSProperties;
}

export function Container(props: ContainerProps) {
  const {
    children,
    variant,
    direction = 'column',
    gap = 0,
    wrap = 'nowrap',
    style,
    className,
    ...rest
  } = props;

  if (variant === 'query') {
    return (
      <div
        {...rest}
        className={[QUERY_CONTAINER_CLASS, className].filter(Boolean).join(' ')}
        style={style}
      >
        <style href="shenbi-query-conditions" precedence="shenbi-components">
          {QUERY_CONTAINER_CSS}
        </style>
        {children}
      </div>
    );
  }

  return (
    <div
      {...rest}
      className={className}
      style={{ display: 'flex', flexDirection: direction, gap, flexWrap: wrap, ...style }}
    >
      {children}
    </div>
  );
}

/** @deprecated Historical compatibility shim. New page module embeds must use Model. */
export function PageEmbed({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}
