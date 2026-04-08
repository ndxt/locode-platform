# Native Canvas Interactions & Crow's Foot ER Relations Walkthrough

Your requested "PowerDesigner / Navicat" Canvas native editing experience is complete! The Canvas is now fully interactive without strictly requiring the bottom drawer for every minor field change.

## 1. Native Table Direct Editing ✍️
You can now interact directly with `TableNode` components on the visual map:
*   **Change Table Name**: Click the title header and type natively to rename the table.
*   **Inline Field Changing**: The Row content is no longer static text!
    *   Click a **Column Name** to replace text inline using an invisible text input.
    *   Click a **Type** (e.g. `INT`, `VARCHAR(20)`) to quickly display a `<select>` drop-down and pick conventional DB types.
    *   Click the **Key Icon** area to toggle the row's Primary Key status (the key icon will toggle between gold and invisible).
*   **Add Fields Rapidly**: Hover over a table node and you will see a subtle `+ Add Field` button at the bottom to inject a new generic row instantly.
*   *Note: Using these fields disables canvas dragging behind the scenes (via the `nodrag` class), so your typing does not accidentally drag the entire diagram!*

## 2. Advanced 1:1 and 1:N Relation Edges ⚓  
We ditched the ugly dotted lines and ported the exact style from your mock-up screenshot!
*   **Drag & Connect (`onConnect`)**: Mouse over any column row to reveal the connection handles. Dragging a line from one column's source handle directly into another's target handle physically instantiates the relational connection `Edge`.
*   **SVG Crow's Foot Notation**: Edges now draw pure database-style geometries. The default relationship maps are designated as `1:N`. 
    *   The "Target/Many" (N) side renders an SVG standard **"Fork"** marker.
    *   The "Source/One" (1) side renders an SVG **"Parallel lines"** (`|-|`) marker.
*   **Strict Orthogonal Paths**: Lines use tight step routing (configured to sharp radii) to guarantee the rigid blueprint-style tracking expected in DB schemas rather than swishy bezier curves.

## 3. Top-Level Canvas Tooling 🛠️
*   **New Table Creation**: Look at the top left of the ER diagram! You will see a persistent floating `+ New Table` button. Clicking it instantly injects a boilerplate `NEW_TABLE` into the middle of your active viewport, which is immediately selectable and editable.

> [!TIP]
> The Canvas and the bottom Drawer Management (`TableManager`) are now securely tethered to the same React Flow state! Any edit made inside the node inline fields will inherently sync down to the advanced grid drawer if it is open, and vice versa!
