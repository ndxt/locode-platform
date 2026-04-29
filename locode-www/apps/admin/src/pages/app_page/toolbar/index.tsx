import {
  AlignLeftOutlined,
  AppstoreAddOutlined,
  FolderOutlined,
  PlayCircleOutlined,
  QuestionCircleOutlined,
} from '@ant-design/icons';
import { FloatButton } from 'antd';
import { useRef } from 'react';
import { appApi } from '@/api';
import { useStore } from '@/store';
import AI from './AI';
import File from './File';
import Help from './Help';
import Info from './Info';
import './style.less';
import type { ToolbarPanelRef } from '../types';

export default function Toolbar() {
  const infoRef = useRef<ToolbarPanelRef>(null);
  const fileRef = useRef<ToolbarPanelRef>(null);
  const helpRef = useRef<ToolbarPanelRef>(null);
  const aiRef = useRef<ToolbarPanelRef>(null);
  const appInfo = useStore((state) => state.appInfo);

  return (
    <>
      <FloatButton.Group
        className="app_toolbar"
        trigger="hover"
        type="primary"
        icon={<AppstoreAddOutlined />}
      >
        <FloatButton
          tooltip={{ title: '运行', placement: 'left' }}
          icon={<PlayCircleOutlined className="green" />}
          onClick={() => window.open(appApi.preview(String(appInfo.applicationId ?? '')), '_blank')}
        />
        <FloatButton
          tooltip={{ title: '信息', placement: 'left' }}
          icon={<AlignLeftOutlined className="blue" />}
          onClick={() => infoRef.current?.open()}
        />
        <FloatButton
          tooltip={{ title: '文件', placement: 'left' }}
          icon={<FolderOutlined className="orange" />}
          onClick={() => fileRef.current?.open()}
        />
        <FloatButton
          tooltip={{ title: '文档', placement: 'left' }}
          icon={<QuestionCircleOutlined />}
          onClick={() => helpRef.current?.open()}
        />
      </FloatButton.Group>
      <Info ref={infoRef} />
      <File ref={fileRef} />
      <Help ref={helpRef} />
      <AI ref={aiRef} />
    </>
  );
}
