import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

export interface ContainerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'style'> {
  children?: ReactNode;
  direction?: CSSProperties['flexDirection'];
  gap?: number;
  wrap?: CSSProperties['flexWrap'];
  style?: CSSProperties;
}

export function Container(props: ContainerProps) {
  const { children, direction = 'column', gap = 0, wrap = 'nowrap', style, ...rest } = props;
  return (
    <div
      {...rest}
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
