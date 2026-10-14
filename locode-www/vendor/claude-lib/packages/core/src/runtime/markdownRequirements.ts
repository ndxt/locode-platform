/** Explicit Markdown task/criterion inventory. Work-status prose never supplies proof. */
export function markdownRequirementInventory(
  source: string,
): Array<{ id: string; criterion: string }> {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const rows: Array<{ id: string; criterion: string }> = [];
  let task: { id: string; title: string; result?: string; criteria: typeof rows } | undefined;
  let fence: { character: string; length: number } | undefined;
  const taskIds = new Set<string>();
  let generatedProgress = false;
  let progressSeen = false;
  const flush = () => {
    if (!task) return;
    rows.push(
      ...(task.criteria.length
        ? task.criteria
        : [{ id: task.id, criterion: task.result ?? task.title }]),
    );
    task = undefined;
  };
  for (const line of lines) {
    const code = /^ {0,3}(`{3,}|~{3,})(.*)/.exec(line);
    if (code) {
      const marker = code[1]!;
      if (!fence) fence = { character: marker[0]!, length: marker.length };
      else if (marker[0] === fence.character && marker.length >= fence.length && !code[2]!.trim())
        fence = undefined;
      continue;
    }
    if (fence) continue;
    if (line.trim() === '<!-- locode-plan-progress -->') {
      if (generatedProgress || progressSeen)
        throw new Error('Duplicate Markdown plan progress section.');
      generatedProgress = true;
      progressSeen = true;
      continue;
    }
    if (line.trim() === '<!-- /locode-plan-progress -->') {
      if (!generatedProgress) throw new Error('Unmatched Markdown plan progress marker.');
      generatedProgress = false;
      continue;
    }
    if (generatedProgress) continue;
    const heading = /^###\s+([A-Za-z][\w-]*)\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      flush();
      if (taskIds.has(heading[1]!)) throw new Error('Duplicate Markdown task identity.');
      taskIds.add(heading[1]!);
      task = { id: heading[1]!, title: heading[2]!, criteria: [] };
      continue;
    }
    if (/^#{1,2}\s/.test(line)) {
      flush();
      continue;
    }
    if (!task) continue;
    const field = line.trim().replace(/^[-*+]\s+/, '');
    const result = /^(?:完成结果|完成条件|Outcome|Completion)\s*[:：]\s*(.+)$/i.exec(field);
    if (result) task.result = result[1]!.trim();
    const criteria = /^(?:核对|验收|Acceptance)\s*[:：]\s*(.+)$/i.exec(field)?.[1];
    if (criteria) {
      for (const item of criteria.split(/[；;]/)) {
        const criterion = /^([A-Za-z][\w-]*)\s+(.+)$/.exec(item.trim());
        if (criterion) task.criteria.push({ id: criterion[1]!, criterion: criterion[2]!.trim() });
      }
    } else {
      const criterion = /^\s*-\s*(?:\[[ xX]\]\s*)?([A-Za-z][\w-]*-A[\w-]*)\s+(.+)$/.exec(line);
      if (criterion) task.criteria.push({ id: criterion[1]!, criterion: criterion[2]!.trim() });
    }
  }
  if (generatedProgress) throw new Error('Incomplete Markdown plan progress section.');
  flush();
  if (!rows.length)
    throw new Error(
      'Markdown requirement source needs explicit stable task headings and completion criteria.',
    );
  if (new Set(rows.map((row) => row.id)).size !== rows.length)
    throw new Error('Duplicate Markdown requirement identity.');
  return rows;
}
