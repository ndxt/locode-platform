import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AntdSchemaIcon } from './AntdSchemaIcon';

describe('AntdSchemaIcon', () => {
  it('按 name 渲染 Ant Design 图标并在名称无效时回退', () => {
    const { container, rerender } = render(<AntdSchemaIcon name="SearchOutlined" />);
    expect(container.querySelector('svg')).not.toBeNull();

    rerender(<AntdSchemaIcon name="NotExistOutlined" />);
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
