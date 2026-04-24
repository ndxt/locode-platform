import { Button } from 'antd';
import { appApi } from '@/api';
import { useStore } from '@/store';

export default function ExportApp() {
  const appInfo = useStore((state) => state.appInfo);

  return (
    <Button
      className="blue"
      onClick={() => window.open(appApi.preview(String(appInfo.applicationId ?? '')), '_blank')}
    >
      预览应用
    </Button>
  );
}
