# Database ER Diagram Plugin Implementation

This plan details the addition of a new Database ER (Entity-Relationship) diagram plugin to the Shenbi Editor (`locode-www`). The plugin will contribute to the Activity Bar, provide a sidebar for databases & tables, and use `@xyflow/react` (React Flow) for a high-fidelity ER canvas.

## User Review Required

> [!IMPORTANT]
> Please review the Mock Data Structure and the UI Layout components. This plan builds the front-end layout and static mock data first as requested. Back-end logic will be deferred.

## Proposed Changes

### `packages/editor-plugins/database-er`

This component will be a new plugin within the `editor-plugins` workspace.

#### [NEW] `package.json` & `tsconfig.json`
Scaffold the standard plugin environment.

#### [NEW] `src/plugin.tsx`
Register the plugin using `defineEditorPlugin`.
- **activityBarItems**: Register the "Database" icon (Database icon from lucide-react) linking to a new panel.
- **primaryPanels**: Register the `DatabaseSidebarPanel` which holds the Resource List and Directory Structure.
- **canvasRenderers**: Register `ERCanvasRenderer` specifically for handling `database-er` file types.

#### [NEW] `src/types.ts`
Define the data structures for the mockup:
```typescript
export interface ColumnDef {
  name: string;
  type: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
}

export interface TableNodeData {
  tableName: string;
  columns: ColumnDef[];
}

// React Flow node type
export interface TableNode extends Node<TableNodeData> {
  type: 'table';
}

// React Flow edge type representing table relationships
export interface RelationEdge extends Edge {
  type: 'relation';
  // Additional relationship metadata (1:1, 1:N) can be added here
}
```

#### [NEW] `src/components/ErCanvas.tsx`
The primary React Flow viewport wrapping `@xyflow/react`.
- Integrates `CanvasToolRail` and `CanvasZoomHud` from `@shenbi/editor-ui` to provide native Shenbi features (Zoom, fit graph, Minimap).

#### [NEW] `src/nodes/TableNode.tsx`
Visual representation of a specific Database Table, copying the style of the screenshot.
- Header: Blue background (`var(--color-primary)` or similar) with Table Icon and Table Name.
- Body: Semi-transparent dark background. List of columns showing a Key icon (if PK), Name, and Type text aligned to the right.
- Handles (`<Handle>`): Dynamically rendered for each column row to allow fine-grained wire connecting (e.g., Column to Column connection).

#### [NEW] `src/edges/RelationEdge.tsx`
Custom edge utilizing `getSmoothStepPath` or `getBezierPath`, possibly rendering crow's foot indicators or relationship markers as SVGs on the ends.

#### [NEW] `src/panels/DatabaseSidebarPanel.tsx`
The left-hand sidebar appearing when clicking the DB Activity Bar icon.
- Split into two vertical halves or stacked lists:
  1. **Resource List**: Icons indicating database types (MySQL, PostgreSQL, etc.).
  2. **Directory Structure**: Grouped trees or categories of tables within the selected database.

#### [NEW] `src/panels/TableDrawerView.tsx`
A Sliding drawer (or Editor Tab) that activates upon clicking a node/table. It will contain mock forms for modifying table structure (Field, Type, Length) and a tab to view table data. 

## Open Questions

> [!WARNING]
> 1. Do you want the ER diagram to exist as an actual "File" in the VFS (.database-er extension) that gets opened in a standard Tab, or should it take over the screen purely by clicking the Activity Bar icon without establishing a tab?
> 2. For editing table structures (adding/removing columns), should it be an Inspector Panel (right sidebar side), a centered Modal, or a full Drawer sliding out from the bottom/side?

## Verification Plan

### Manual Verification
- Verify the Activity bar now runs the "Database" icon.
- Click the "Database" icon; verify the left sidebar renders the resource list and the directory tree.
- Manually mock a `.database-er` JSON schema and load it to view the React Flow canvas.
- Verify `TableNode` renders exactly like the "PowerDesigner" style (Dark themes, keys, distinct column rows).
- Verify moving/zooming/minimap functions behave exactly like the Gateway plugin.
