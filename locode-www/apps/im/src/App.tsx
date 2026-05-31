import { useEffect, useState } from 'react';
import { useImStore } from './store/imStore';
import MobileApp from './mobile/MobileApp';
import PcApp from './pc/PcApp';

export default function App() {
  const { setAuth } = useImStore();
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    // 优先从 localStorage 读取（与 legacy 前端同源时自动可用）
    const stored = JSON.parse(
      localStorage.getItem('locode2_store') ?? '{}',
    ) as Record<string, unknown>;
    const storedToken = stored['accessToken'] as string | undefined;
    const storedUserCode = (
      stored['userInfo'] as Record<string, string> | undefined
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
    return () => window.removeEventListener('resize', handleResize);
  }, [setAuth]);

  return isMobile ? <MobileApp /> : <PcApp />;
}

