import { Empty } from 'antd';
import { useImStore } from '../store/imStore';
import ChatPanel from '../components/ChatPanel';
import LeftPanel from './components/LeftPanel';

export default function PcApp() {
  const { selectedConversation } = useImStore();

  return (
    <div className="flex h-full bg-white">
      {/* 左侧面板 */}
      <div className="w-72 flex-shrink-0 border-r border-gray-200">
        <LeftPanel />
      </div>

      {/* 右侧聊天区域 */}
      <div className="flex-1 flex flex-col">
        {selectedConversation ? (
          <ChatPanel
            receiver={selectedConversation.targetId}
            conversationType={selectedConversation.conversationType}
            targetName={selectedConversation.targetName}
          />
        ) : (
          <div className="flex items-center justify-center h-full">
            <Empty description="选择一个联系人开始聊天" />
          </div>
        )}
      </div>
    </div>
  );
}
