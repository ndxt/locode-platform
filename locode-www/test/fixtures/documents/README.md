# Shared document inputs

`low-code-engine-whitepaper.pdf` is the unchanged repository PDF used by the actual built MCP CLI
and Web API attachment regressions. It is a test input, not a description of the current Locode
implementation or a production resource.

- Size: 11,370,302 bytes.
- SHA-256: `15e2e9da04b165e952ab9eaec8f431d684d1ecfe8133be187812bb4fa18a5990`.
- Consumers: `packages/locode-mcp/test/stdio-built-pdf.test.mjs` and
  `vendor/claude-lib/apps/web-api/test/built-attachment-extraction.test.mjs`.

Both tests copy or read this single fixture from code, then run in isolated temporary workspaces
without reading the repository `document/` directory. Test outputs belong to ignored test-result
directories; new test inputs should be added here only when they are genuinely shared.
