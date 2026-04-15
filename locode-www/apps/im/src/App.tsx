import ChatWindow from './pages/ChatWindow';
import { useImStore } from './store/imStore';
import { useEffect } from 'react';

export default function App() {
  const { currentUser, setAuth } = useImStore();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    // 优先从 localStorage 读取（与 base_vue 同源时自动可用）
    const stored = JSON.parse(localStorage.getItem('locode2_store') ?? '{}') as Record<string, unknown>;
    const storedToken = stored['accessToken'] as string | undefined;
    const storedUserCode = (stored['userInfo'] as Record<string, string> | undefined)?.['userCode'];

    // 降级到 URL 参数（Flutter WebView 场景）
    const token = storedToken ?? params.get('token') ?? undefined;
    const userCode = storedUserCode ?? params.get('userCode') ?? undefined;

    if (token && userCode) {
      setAuth(token, userCode);
    }
  }, [setAuth]);

  const params = new URLSearchParams(window.location.search);
  const receiver = params.get('receiver') ?? '';

  if (!receiver) {
    return (
      <div className="flex items-center justify-center h-screen text-gray-500">
        请通过 URL 参数指定接收方，例如：?receiver=userCode&token=xxx&userCode=yyy
      </div>
    );
  }

  return (
    <div className="h-screen">
      <ChatWindow receiver={receiver} />
    </div>
  );
}
