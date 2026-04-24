import { Button, Input } from 'antd';
import { useState } from 'react';
import { Modal } from '@/components';
import type { SetCodeProps } from '../../types';

export default function SetCode({ title, value = '', onOk }: SetCodeProps) {
  const [code, setCode] = useState(value);

  return (
    <Modal
      title={title}
      width={700}
      after={(read) => {
        setCode(value);
        read();
      }}
      submit={() => {
        onOk(code);
        return true;
      }}
    >
      <Button key="trigger" size="small" type="link">
        编辑
      </Button>
      <Input.TextArea rows={14} value={code} onChange={(event) => setCode(event.target.value)} />
    </Modal>
  );
}
