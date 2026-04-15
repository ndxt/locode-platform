import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useImStore } from './store/imStore';
import ConversationList from './pages/ConversationList';
import ChatWindow from './pages/ChatWindow';

export default function App() {
  const { setAuth } = useImStore();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    // 优先从 localStorage 读取（与 base_vue 同源时自动可用）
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
  }, [setAuth]);

  return (
    <BrowserRouter>
      <div className="h-screen flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0">
          <Routes>
            <Route path="/" element={<ConversationList />} />
            <Route path="/chat/:userCode" element={<ChatWindow />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </BrowserRouter>
  );
}
