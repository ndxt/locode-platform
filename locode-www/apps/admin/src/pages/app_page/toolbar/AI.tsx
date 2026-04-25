import { Drawer } from 'antd';
import { forwardRef, useImperativeHandle, useState } from 'react';
import type { ToolbarPanelRef } from '../types';

const AI = forwardRef<ToolbarPanelRef>(function AI(_, ref) {
  const [visible, setVisible] = useState(false);

  useImperativeHandle(ref, () => ({ open: () => setVisible(true) }));

  return (
    <Drawer
      title="AI"
      placement="right"
      size={500}
      closable={false}
      styles={{ mask: { background: 'transparent' } }}
      open={visible}
      onClose={() => setVisible(false)}
    >
      AI
    </Drawer>
  );
});

export default AI;
