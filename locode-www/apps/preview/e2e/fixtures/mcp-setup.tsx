import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CodexMcpSetupDialog } from '../../src/locode/CodexMcpSetupDialog';

function Fixture() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>配置 MCP</button>
      <CodexMcpSetupDialog
        open={open}
        onClose={() => setOpen(false)}
        baseUrl="https://example.invalid"
        apiPrefix="/api"
        mcpStatusScope="local-browser-verification"
        targetApplication={{ applicationId: 'fixture-app', topUnit: 'fixture-tenant' }}
        onListMcpTokens={async () => []}
      />
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
