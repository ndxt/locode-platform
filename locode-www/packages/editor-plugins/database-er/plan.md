# Canvas Interactive Experience Blueprint

To achieve the native "PowerDesigner" experience you mentioned (adding tables/fields, inline editing types, and dragging 1:n relations directly on the canvas diagram), we need to expand the capabilities of the ER Canvas significantly.

## Proposed Changes

### 1. Drag & Drop Relational Lines (1:1, 1:N)
- **Canvas `onConnect` Hook**: Enable the React Flow event so dragging from a Field's `source` handle to another Field's `target` handle generates a physical `RelationEdge` on-the-fly.
- **Edge Data Schema**: Extrapolate the edge to store a `relationType` property (`1:1`, `1:N`, `N:1`).
- **Crow's Foot Edge Rendering**: Upgrade `RelationEdge.tsx` to read the `relationType`. Instead of standard dots, it will render SVG paths representing the "fork" (Crow's Foot) for `N` and standard double-bars for `1`, closely matching the screenshot you provided.
- **Edge Context Menu**: Click an edge to cycle or select relationship types (`1:N` vs `1:1`).

### 2. Native TableNode Editing
Instead of solely relying on the bottom Drawer, we will overlay intuitive interactive capabilities inside the canvas nodes themselves.
- **Add Column Inline**: Hovering over a `TableNode` will display a small `+` icon at the bottom of the table to instantly add a new row/field.
- **Click-to-Edit Columns**:
  - Clicking the *Field Name* drops it into an inline text `<input>`.
  - Clicking the *Type* drops a `<select>` to change data types.
  - Clicking the *Key Icon area* toggles Primary Key status.
- **Nodrag Properties**: Ensure that when these inline `<input>` boxes are focused, React Flow's zoom/pan features are temporarily suspended so you can type normally.

### 3. Canvas Toolbar (Add Table)
- Add a top-level transparent Toolbar inside the canvas (e.g., using `CanvasToolRail` or standard absolute floating buttons) providing a "New Table" button. Clicking it places a generic `New_Table` at the center of the viewport for you to edit.

## User Feedback Required

> [!IMPORTANT]
> 1. **Inline Edit vs Property Panel Synchronization**: Right now we have the bottom drawer (Navicat-style Tab) managing column edits. If we add full inline-editing to the Canvas Nodes, do you still want to keep the bottom Drawer/Tab active, or strictly rely on canvas node editing?
> 2. **Crow's Foot Styling**: Is the standard Information Engineering (IE) crow's foot notation (parallel lines for 1, fork for N) exactly what you want for the edges?

Once you approve, I will directly enable the React Flow `onConnect` handlers and embed inline `input` logic inside the Table nodes!
