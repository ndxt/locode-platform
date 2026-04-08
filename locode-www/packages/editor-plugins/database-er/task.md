# Database ER Diagram Plugin Task Checklist

- `[x]` Discuss and define implementation plan
- `[/]` Scaffold plugin package (`package.json`, `tsconfig.json`)
- `[x]` Define Types (`src/types.ts`)
- `[x]` Create Entry Files (`src/index.ts`, `src/plugin.tsx`)
- `[/]` Create Data View Layout (`src/panels/DatabaseSidebarPanel.tsx`, Mock Tree View)
- `[/]` Create ER Diagram View (`src/components/ErCanvas.tsx`)
- `[ ]` Implement Table Node styles and components (`src/nodes/TableNode.tsx`, `src/styles/er.css`)
- `[x]` Implement Relation Edge component (`src/edges/RelationEdge.tsx`)
- `[x]` Introduce Mock Data (Loading a sample database into React flow nodes)
- `[x]` Register the plugin into the global editor configuration 
- `[x]` Upgrade Table Editor to "Navicat Style" (`src/panels/TableManager.tsx`)
- `[x]` Canvas Native Overhaul
  - `[x]` Crow's foot relation edges (1:1, 1:N) & Drag `onConnect` binding
  - `[x]` Native inline table field editing & type dropdowns
  - `[x]` New Table canvas tool
- `[x]` Integrate Antd Components for UI dressing
