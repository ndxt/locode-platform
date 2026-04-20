import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ConversationList from './pages/ConversationList';
import ChatWindow from './pages/ChatWindow';

export default function MobileApp() {
  return (
    <BrowserRouter>
      <div className="h-screen flex flex-col">
        <Routes>
          <Route path="/" element={<ConversationList />} />
          <Route path="/chat/:userCode" element={<ChatWindow />} />
          <Route path="/group/:groupId" element={<ChatWindow />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
