import { useEffect, useState } from 'react';
import { useImStore } from './store/imStore';
import MobileApp from './mobile/MobileApp';
import PcApp from './pc/PcApp';
import { Button } from 'antd';
import PrivateAssistant from './assistant/PrivateAssistant';
import { imAssistantConfig } from './assistant/assistant-config';

export default function App() {
  const { setAuth, authToken } = useImStore();
  const [isMobile, setIsMobile] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    // 优先从 localStorage 读取（与 legacy 前端同源时自动可用）
    const stored = JSON.parse(localStorage.getItem('locode2_store') ?? '{}') as Record<
      string,
      unknown
    >;
    const storedToken = stored['accessToken'] as string | undefined;
    const storedUserCode = (
      (stored['user'] ?? stored['userInfo']) as Record<string, string> | undefined
    )?.['userCode'];

    // 降级到 URL 参数（Flutter WebView 场景）
    const token = storedToken ?? params.get('token') ?? undefined;
    const userCode = storedUserCode ?? params.get('userCode') ?? undefined;

    if (token && userCode) {
      setAuth(token, userCode);
    }

    // Flutter Bridge
    window.__FLUTTER_BRIDGE__ = {
      setAuth(t, u) {
        setAuth(t, u);
      },
    };

    // 判断是否为移动端
    const mode = params.get('mode');
    if (mode === 'mobile') {
      setIsMobile(true);
    } else if (mode === 'pc') {
      setIsMobile(false);
    } else {
      // 根据屏幕宽度判断
      setIsMobile(window.innerWidth < 768);
    }

    const handleResize = () => {
      if (!mode) {
        setIsMobile(window.innerWidth < 768);
      }
    };

    window.addEventListener('resize', handleResize);
    const refreshAuth = (event: StorageEvent) => {
      if (event.key !== 'locode2_store' && event.key !== null) return;
      try {
        const value = JSON.parse(localStorage.getItem('locode2_store') ?? '{}');
        setAuth(value.accessToken ?? '', value.user?.userCode ?? value.userInfo?.userCode ?? '');
      } catch {
        setAuth('', '');
      }
    };
    window.addEventListener('storage', refreshAuth);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('storage', refreshAuth);
      delete window.__FLUTTER_BRIDGE__;
    };
  }, [setAuth]);

  return (
    <div className="h-full flex flex-col">
      <div className="p-2 border-b border-gray-200 flex gap-2">
        <Button onClick={() => setAssistantOpen(false)}>消息</Button>
        {imAssistantConfig.enabled && (
          <Button onClick={() => setAssistantOpen(true)}>个人业务助手</Button>
        )}
      </div>
      <div className="flex-1 min-h-0" key={authToken}>
        {assistantOpen ? <PrivateAssistant /> : isMobile ? <MobileApp /> : <PcApp />}
      </div>
    </div>
  );
}
