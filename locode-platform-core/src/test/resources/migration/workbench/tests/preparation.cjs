const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const ts = require("../../../../../../../locode-www/node_modules/typescript");
const base = path.resolve(
  __dirname,
  "../基础数据迁移/基础数据迁移工作台.modules",
);
function load(name) {
  const module = { exports: {} };
  const code = ts.transpileModule(
    fs.readFileSync(path.join(base, name + ".tsx"), "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  new Function("module", "exports", "require", code)(
    module,
    module.exports,
    (name) => load(name.replace("./", "")),
  );
  return module.exports;
}
const preparation = load("preparation");
const antd = Object.fromEntries(
  [
    "Card",
    "Space",
    "Button",
    "Tag",
    "Row",
    "Col",
    "Statistic",
    "Collapse",
    "Alert",
    "Table",
    "Modal",
    "Spin",
    "Empty",
    "Tree",
    "Select",
    "Segmented",
  ].map((k) => [k, k]),
);
antd.Typography = { Text: "Text" };
antd.Input = { Search: "Search" };
const icons = {
  Search: "SearchIcon",
  Play: "Play",
  CheckSquare: "CheckSquare",
};
function nodes(tree) {
  return tree && typeof tree === "object"
    ? [
        tree,
        ...(tree.children || []).flatMap(nodes),
        ...nodes(tree.props?.action),
        ...(tree.props?.items || []).flatMap((i) => nodes(i.children)),
      ]
    : [];
}
function hooks() {
  let cursor = 0;
  const values = [],
    dependencies = [],
    cleanups = [],
    effects = [];
  const React = {
    Fragment: "Fragment",
    createElement: (type, props, ...children) => ({
      type,
      props: props || {},
      children: children.flat(Infinity),
    }),
    useState(initial) {
      const i = cursor++;
      if (!(i in values)) values[i] = initial;
      return [
        values[i],
        (v) => (values[i] = typeof v === "function" ? v(values[i]) : v),
      ];
    },
    useRef(initial) {
      const i = cursor++;
      return (values[i] ||= { current: initial });
    },
    useEffect(fn, deps) {
      const i = cursor++;
      if (
        !dependencies[i] ||
        deps.some((v, n) => !Object.is(v, dependencies[i][n]))
      ) {
        effects.push(() => {
          cleanups[i]?.();
          cleanups[i] = fn();
        });
        dependencies[i] = deps;
      }
    },
  };
  return {
    React,
    render(fn) {
      cursor = 0;
      const result = nodes(fn());
      while (effects.length) effects.shift()();
      return result;
    },
  };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));
async function test() {
  const h = hooks(),
    calls = [];
  let saved = 0,
    closed = 0;
  const props = {
    React: h.React,
    antd,
    mode: { action: "INITIAL_RULE" },
    scope: { comparisonId: "cmp", comparisonVersion: 2 },
    running: false,
    close: () => closed++,
    saved: async () => saved++,
    api: async (name, body) => {
      calls.push({ name, body });
      if (name === "rulesPreview")
        return {
          receipt: "snapshot-bound",
          byStage: [
            {
              stageId: 3,
              before: { issues: 130 },
              after: { issues: 4, actions: { CREATE: 126 } },
              resolved: 126,
              newIssues: 0,
            },
          ],
        };
      if (name === "rulesSave") return {};
      throw new Error("Unexpected write: " + name);
    },
  };
  let tree = h.render(() => preparation.InitialPreparationDialog(props));
  await flush();
  tree = h.render(() => preparation.InitialPreparationDialog(props));
  assert.equal(calls[0].name, "rulesPreview");
  assert.equal(calls[0].body.initialRelationRule, true);
  assert.equal(
    tree.find((n) => n.type === "Table").props.dataSource[0].resolved,
    126,
  );
  assert.equal(
    tree.find((n) => n.type === "Modal").props.okButtonProps.disabled,
    false,
  );
  await tree.find((n) => n.type === "Modal").props.onOk();
  assert.equal(calls[1].name, "rulesSave");
  assert.equal(calls[1].body.receipt, "snapshot-bound");
  assert.equal(saved, 1);
  assert.equal(closed, 1);
  assert.ok(
    calls.every((c) => !["configure", "synchronize"].includes(c.name)),
    "rule confirmation never modifies roots or starts migration",
  );
  const c = hooks(),
    selectionCalls = [];
  const selectionProps = {
    React: c.React,
    antd,
    mode: { action: "INITIAL_RELATION", itemId: "user" },
    scope: { comparisonId: "cmp", comparisonVersion: 2 },
    running: false,
    close() {},
    saved: async () => {},
    api: async (name, body) => {
      selectionCalls.push({ name, body });
      return name === "detail"
        ? {
            id: "user",
            version: 4,
            data: {
              label: "人员",
              initialRelationOptions: [
                { key: "good", available: true, dependencies: [] },
                { key: "blocked", available: false, dependencies: [] },
              ],
            },
          }
        : {};
    },
  };
  let selected = c.render(() =>
    preparation.InitialPreparationDialog(selectionProps),
  );
  await flush();
  selected = c.render(() =>
    preparation.InitialPreparationDialog(selectionProps),
  );
  const table = selected.find((n) => n.type === "Table");
  assert.equal(
    table.props.rowSelection.getCheckboxProps(table.props.dataSource[1])
      .disabled,
    true,
  );
  assert.equal(
    selected.find((n) => n.type === "Modal").props.okButtonProps.disabled,
    true,
  );
  table.props.rowSelection.onChange(["good"]);
  selected = c.render(() =>
    preparation.InitialPreparationDialog(selectionProps),
  );
  await selected.find((n) => n.type === "Modal").props.onOk();
  assert.deepEqual(selectionCalls[1], {
    name: "decide",
    body: {
      decisionType: "INITIAL_RELATION",
      itemId: "user",
      version: 4,
      initialRelationKey: "good",
    },
  });
  assert.match(
    preparation.preparationLabel({
      action: "SKIP",
      problem: "DEPENDENCY",
      preparation: {
        next: { objectType: "USER", reason: "INITIAL_UNIT_CONFIRMATION" },
      },
    }),
    /等待用户建立.*初始机构关系/,
  );
  const actions = [],
    card = nodes(
      preparation.default({
        React: h.React,
        antd,
        value: {
          ready: 0,
          needsConfirmation: 130,
          autoIncludeCount: 0,
          blocked: 2,
          items: [
            {
              reason: "INITIAL_UNIT_CONFIRMATION",
              action: "INITIAL_RULE",
              stageId: 3,
              status: "NEEDS_CONFIRMATION",
              count: 130,
              samples: [],
            },
          ],
        },
        onAction: (v) => actions.push(v),
      }),
    );
  card.find((n) => n.type === "Button").props.onClick();
  assert.equal(actions[0].action, "INITIAL_RULE");
  const w = hooks(),
    workspaceCalls = [],
    Workspace = load("object-workspace").default;
  let cmp = { id: "before", version: 1, state: "READY" };
  const wp = {
    React: w.React,
    antd,
    icons,
    stage: 3,
    comparison: cmp,
    includeInactive: false,
    running: false,
    api: async (name, body) => {
      workspaceCalls.push({ name, body });
      return name === "workspace"
        ? {
            summary: { source: 130 },
            rangeSummary: { actions: {} },
            stagePreparation: { executable: 0, needsConfirmation: 130 },
            preparation: { needsConfirmation: 130 },
          }
        : { objList: [], pageDesc: { totalRows: 0 } };
    },
    preview() {},
    onPreparation() {},
    rootConfiguration: {},
    refreshKey: 0,
  };
  let wt = w.render(() => Workspace(wp));
  await flush();
  wt = w.render(() => Workspace(wp));
  assert.ok(
    wt.some((n) => n.type === "Button" && n.children.includes("处理前置条件")),
  );
  wt.find((n) => n.type === "Search").props.onSearch("张");
  wt = w.render(() => Workspace(wp));
  await flush();
  wp.comparison = { id: "after", version: 2, state: "READY" };
  wt = w.render(() => Workspace(wp));
  await flush();
  wt = w.render(() => Workspace(wp));
  assert.equal(
    workspaceCalls.filter((c) => c.name === "workspace").at(-1).body.filter
      .query,
    "张",
    "new preflight retains the browsing scope",
  );
  console.log(
    "Preparation guidance, rule simulation/save, initial relation choices and filter preservation passed",
  );
}
test().catch((error) => {
  console.error(error);
  process.exit(1);
});
