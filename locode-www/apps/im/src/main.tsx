import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'antd/dist/reset.css';
import './index.css';
import App from './App';
import { useImStore } from './store/imStore';

// Flutter Bridge：供 Flutter WebView 调用
window.__FLUTTER_BRIDGE__ = {
  setAuth(token: string, userCode: string) {
    useImStore.getState().setAuth(token, userCode);
  },
};

const el = document.getElementById('root');
if (!el) throw new Error('Root element not found');

createRoot(el).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
