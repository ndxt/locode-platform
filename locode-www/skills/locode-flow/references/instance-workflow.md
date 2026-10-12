# Workflow instance diagnosis

For instance lists read `skill://locode-flow/references/flow-instance-list.md`; for graph/progress/logs/node operations read `skill://locode-flow/references/flow-instance-graph.md`.

- Inspect live instances through read-only `flow_list_instances`, `flow_get_instance_graph` and `flow_list_logs` before proposing definition changes. Preserve the actual flowInstId and nodeInstId.
- The built-in list is the `workflow.instances` workbench view. Do not generate a separate PageSchema table or workflow definition unless a custom business page is requested.
- Open a runtime graph with `workflow.instance` and a nonempty `flowInstId`. Runtime node operations additionally require a nonempty `nodeInstId`; never substitute a design node ID.
- Plugin UI uses `FLOW_HOST_COMMAND_IDS` workflow host commands, not direct backend calls.
- Runtime graph views are read-only. Never save instance state, progress or logs into the workflow definition.

State which instances/nodes and time range were observed, what the backend reported, and which branches remain unobserved. These tools diagnose runtime state; their success does not itself authorize a node operation or prove all instances passed. Follow the selected reference and existing task authorization for any requested operation.

For reviewed approval and business terminal-state evidence, read `semantic-acceptance.md` and use
`mcp__locode_flow__verify_approval` with the actual instance/node IDs. The verifier performs only
authenticated native reads; it neither starts nor submits an instance.
