import { FunctionOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useState } from 'react';
import { Modal } from '@/components';
import { MonacoContent } from '@shenbi/monaco-tools';
import type { SetCodeProps } from '../../types';

export default function SetCode({
  title,
  use,
  value = '',
  language = 'typescript',
  onOk,
}: SetCodeProps) {
  const [code, setCode] = useState(value);

  const afterOpen = (read: () => void): void => {
    setCode(value);
    read();
  };

  return (
    <Modal
      title={`编辑${title}`}
      width={1000}
      after={afterOpen}
      submit={() => {
        onOk(code);
        return true;
      }}
    >
      <Button key="trigger" type="primary" size="small" shape="circle" disabled={!use}>
        <FunctionOutlined style={{ fontSize: 16 }} />
      </Button>
      <MonacoContent value={code} language={language} height={600} onChange={setCode} />
    </Modal>
  );
}
