import { previewText, usePreviewLocale } from '../frontend-i18n';
import type { ComponentType, CSSProperties, MouseEvent } from 'react';
import * as Icons from '@ant-design/icons';

const DEFAULT_ICON_NAME = 'QuestionCircleOutlined';

export interface AntdSchemaIconProps {
  name?: string;
  spin?: boolean;
  rotate?: number;
  twoToneColor?: string;
  className?: string;
  style?: CSSProperties;
  onClick?: (event: MouseEvent<HTMLSpanElement>) => void;
}

function resolveIconComponent(name: unknown): ComponentType<any> {
  const iconName = typeof name === 'string' && name.trim() ? name.trim() : DEFAULT_ICON_NAME;
  const IconComponent = (Icons as Record<string, unknown>)[iconName];
  if (typeof IconComponent === 'function') {
    return IconComponent as ComponentType<any>;
  }
  return Icons.QuestionCircleOutlined;
}

export function AntdSchemaIcon({ name, ...props }: AntdSchemaIconProps) {
  usePreviewLocale();
  const IconComponent = resolveIconComponent(name);
  return <IconComponent {...props} />;
}
