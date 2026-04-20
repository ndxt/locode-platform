import { useParams, useNavigate } from 'react-router-dom';
import ChatPanel from '../../../components/ChatPanel';

export default function ChatWindow() {
  const { userCode: receiver = '' } = useParams<{ userCode: string }>();
  const navigate = useNavigate();

  return (
    <ChatPanel
      receiver={receiver}
      conversationType="C"
      targetName={receiver}
      onBack={() => navigate('/')}
    />
  );
}
