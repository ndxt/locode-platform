# Agent Runtime

Engine-neutral contracts for Locode's right-side AI Agent host.

The package defines `AgentRuntime`, `AgentSession`, capabilities, engine
descriptors, and lazy engine registrations. UI and editor integrations should
depend on these contracts instead of a concrete Claude or Pi implementation.

Compatibility rules:

- `claude` remains the default engine.
- A session belongs to exactly one engine.
- Capabilities control UI availability; consumers should not branch on an
  engine id for feature visibility.
- Existing Claude runtime type names remain compatibility aliases in the
  vendored runtime package.
