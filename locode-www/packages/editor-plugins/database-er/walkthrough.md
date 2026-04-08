# Schema Compare Diff Status (状态对比机制)

As approved in our Blueprint, the database-er plugin now has a fully featured tracking layer utilizing Git-style Diff statuses built right into the ER Canvas interface to handle your concern about synchronization inconsistencies!

## Try the Mock Data View! 🧪
Currently, if you open or reload your ER preview, I have intentionally infected the mock data with **Simulated Conflicting Diff States**. Look at the canvas to see this in action:

1. **The `DEPARTMENT` Table**:
   - Visual: **Solid Green Border** & Green Table Header. 
   - Status tag: **[+]** attached to the table title.
   - Meaning: This table belongs exclusively to the ER Model right now. It is a completely new entity constructed on the canvas that the physical Database does not know about yet. Every internal row inherits a light green hue.

2. **The `JOB` Table - Missing Column (`LEGACY_TIER`)**:
   - Visual: **Faded Red Background** with striking **Red Strikethrough Text** (~~LEGACY_TIER~~).
   - Status badge in TableManager: **[-] Del**
   - Meaning: A classic "Drop" trace. The ER graph expects this column, but during the sync comparison, we discovered the real database has completely dropped it. The canvas locks this field (`readOnly`) to prevent further edits.

3. **The `JOB` Table - Type Modification (`JOB_TITLE`)**:
   - Visual: You will notice the row takes on an **Amber/Orange Highlight** combined with a thicker orange left border. 
   - Status badge: A small **✎ (Modified)** pencil icon sits next to the name.
   - Meaning: There's a schema conflict. E.g., The raw Database expects `VARCHAR(35)`, but a user explicitly changed it to `TEXT` on our canvas just now.

## Deep Integration

> [!NOTE]
> The beauty of this is that it spans across modules—**These Diff states instantly map downstream directly into your `TableManager` Structure Grid!** 

If you click the `JOB` table to open your bottom Drawer Editor, look at the very first column of your Structure Configurator. An explicit `Status` badge column has been cleanly appended (`[+] New`, `[*] Edit`, `[-] Del`) precisely indicating line-by-line where your ER conflicts with the database!
