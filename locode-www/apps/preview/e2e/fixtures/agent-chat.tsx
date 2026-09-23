import { useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import { AgentChatView, type AgentChatAttachment } from '@shenbi/locode-runtime-components';

function Fixture() {
  const params = new URLSearchParams(location.search);
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<AgentChatAttachment[]>([]);
  const [conversation, setConversation] = useState('inventory');
  return (
    <ConfigProvider>
      <main
        style={
          params.has('fill')
            ? {
                padding: 16,
                boxSizing: 'border-box',
                width: Number(params.get('container') || 748) + 32,
                maxWidth: '100%',
                height: 900,
                display: 'flex',
              }
            : {
                padding: 16,
                width: Number(params.get('container') || 900) + 32,
                maxWidth: '100%',
                boxSizing: 'border-box',
                display: 'flex',
              }
        }
      >
        <AgentChatView
          style={
            {
              '--locode-floating-right-bottom-offset': params.has('im') ? '68px' : '0px',
            } as CSSProperties
          }
          displayMode={params.get('mode') === 'floating' ? 'floating' : 'inline'}
          preview={params.has('preview')}
          showHeader={!params.has('hideTitle')}
          fillContainer={params.has('fill')}
          defaultOpen={!params.has('closed')}
          title="业务办理助手"
          conversationItems={[
            { key: 'inventory', label: '库存查询' },
            { key: 'approval', label: '审批事项' },
          ]}
          activeConversationId={conversation}
          onConversationSelect={setConversation}
          width={Number(params.get('width') || 900)}
          height={620}
          attachmentDisplay={params.get('upload') === 'dropzone' ? 'dropzone' : 'compact'}
          messages={[
            {
              key: 'welcome',
              role: 'ai',
              content:
                conversation === 'inventory'
                  ? '您好，我是库存管理系统的智能助手，请问有什么可以帮您？'
                  : '已进入审批事项会话',
            },
            ...(params.has('timestamps')
              ? [
                  { key: 'user', role: 'user', createdAt: Date.now(), content: '请帮我查询库存' },
                  {
                    key: 'reply',
                    role: 'ai',
                    createdAt: Date.now(),
                    content: params.has('short') ? (
                      '已查询库存，当前库存数据正常。'
                    ) : (
                      <div>
                        <p>{'库存说明'.repeat(25)}</p>
                        <pre>{'long_code_'.repeat(50)}</pre>
                        <table>
                          <tbody>
                            <tr>
                              <td>{'column'.repeat(30)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
          input={input}
          onInputChange={setInput}
          onSubmit={() => setInput('')}
          attachments={files}
          onAttachFiles={(selected) =>
            setFiles((previous) => [
              ...previous,
              ...selected.map((file) => ({
                id: file.name,
                name: file.name,
                status: 'done' as const,
              })),
            ])
          }
          onRemoveAttachment={(id) =>
            setFiles((previous) => previous.filter((file) => file.id !== id))
          }
        />
        {params.has('im') && (
          <button
            aria-label="即时通讯"
            style={{ position: 'fixed', bottom: 24, right: 24, width: 56, height: 56 }}
          >
            IM
          </button>
        )}
      </main>
    </ConfigProvider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
