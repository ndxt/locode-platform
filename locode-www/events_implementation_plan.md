# Events 面板交互重设计

## 设计概览

将 Events 面板从「下拉框选方法」升级为「输入即检索 + 方法芯片展示」的现代交互模式。

![Events Panel Redesign](C:/Users/zhang/.gemini/antigravity/brain/fcacdef9-99db-43d9-b430-7ad190b442b4/events_panel_redesign_1775115827158.png)

## 核心交互

### `MethodBindInput` 组件（新增）

一个轻量的「方法绑定输入框」，不使用 Lexical（方法选择是单值选择，不需要富文本），但复用 ExpressionInput 的下拉样式：

| 状态 | 展示 |
|------|------|
| **已绑定** | 显示方法名芯片（黄色 pill）`query()` + `×` 清除按钮 |
| **未绑定** | 显示可编辑 `<input>`，输入时过滤方法列表，下拉展示匹配结果 |
| **聚焦** | 输入文字过滤方法，↑↓ 选择、Enter 确认、Esc 关闭 |

> [!TIP]
> 不使用 Lexical 的原因：方法绑定是「从 N 个选项选一个」的场景，用 `<input>` + 下拉列表足够。Lexical 更适合自由输入文本 + 内联引用的场景（如 ExpressionInput）。强行用 Lexical 反而增加复杂度。

### 三个使用场景

---

#### 1. Lifecycle 生命周期绑定

```
PAGE LIFECYCLE
┌──────────────────────────────────────────┐
│ onLoad    │ [🔗 query()           ×]     │
│ onMount   │ [  bind method...       ]     │
│ onUnmount │ [  bind method...       ]     │
└──────────────────────────────────────────┘
```

- 每行：`label` + `MethodBindInput`
- 替代 `<select>` 下拉框
- 用 `MethodBindInput` 的 `value` 和 `onChange` 控制

---

#### 2. State Watchers

```
STATE WATCHERS                         [+ Add]
┌──────────────────────────────────────────┐
│ 🟢 [state.loading         ] → [query() ×]│
│    ☑ Enabled                        🗑   │
└──────────────────────────────────────────┘
```

- **Source path**：继续用 `ExpressionInput`（支持 `{{` 变量引用）
- **Handler method**：改用 `MethodBindInput`
- 去掉 source kind `<select>`（state/params），改为直接在 ExpressionInput 输入完整路径
- 更紧凑的单行卡片式布局

---

#### 3. Component Events

```
COMPONENT EVENTS
┌──────────────────────────────────────────┐
│ onClick   [🔗 handleSubmit()      ×]     │
│ onChange  [  bind method...         ]     │
│                            [+ Add Event] │
└──────────────────────────────────────────┘
```

- 替代当前的 JSON 编辑 + 下拉框
- 每个事件一行，展示已绑定的方法名芯片
- 由于 `ActionChain` 支持多个 action，绑定时自动生成 `[{type:'callMethod', name: 'xxx'}]`

---

## Proposed Changes

### 新增组件

#### [NEW] `MethodBindInput` 组件

位于 `packages/expression-input/src/MethodBindInput.tsx`

```tsx
interface MethodBindInputProps {
  value: string;              // 当前方法名（空字符串 = 未绑定）
  methods: string[];          // 可选方法列表
  onChange: (method: string) => void;
  placeholder?: string;
  className?: string;
}
```

特点：
- **已绑定状态**：渲染黄色 pill 芯片 + `()` 后缀 + `×` 清除按钮
- **编辑状态**：`<input>` + 键盘过滤 + 定位到 caret 下方的浮动下拉
- 复用 `.expr-typeahead` CSS 样式
- 从 `@shenbi/expression-input` 包导出

#### [NEW] `MethodBindInput` CSS

`packages/expression-input/src/styles/method-bind-input.css` — 方法芯片样式

---

### 修改 `SetterPanel.tsx`

#### [MODIFY] [SetterPanel.tsx](file:///c:/Users/zhang/Code/Centit/locode-platform/locode-www/packages/editor-plugins/setter/src/SetterPanel.tsx)

**Lifecycle 部分（Line 1190~1215）：** `<select>` → `<MethodBindInput>`

**Watchers 部分（Line 1236~1323）：**
- 去掉 source kind `<select>`
- Handler `<select>` → `<MethodBindInput>`
- 改为更紧凑的水平布局

**Component Events 部分（Line 1348~1440）：**
- 去掉 JSON `ExpressionInput` 编辑器
- 去掉快速绑定下拉框
- 改为每个事件一行 `MethodBindInput`

---

### 导出变更

#### [MODIFY] [index.ts](file:///c:/Users/zhang/Code/Centit/locode-platform/locode-www/packages/expression-input/src/index.ts)

新增导出 `MethodBindInput` 和 `MethodBindInputProps`

---

## Open Questions

> [!IMPORTANT]
> 1. **Component Events 简化**：当前的组件事件支持完整 `ActionChain`（JSON 编辑），简化为只绑定一个方法会丧失灵活性。你觉得是否可以接受？或者需要保留一个「高级编辑」入口（如点击小齿轮切换到 JSON 模式）？
>
> 2. **Watcher source path**：现在单独有个 `state`/`params` 下拉来切前缀，去掉后直接在 ExpressionInput 输入完整路径（如 `state.loading`），是否 OK？

## Verification Plan

### Manual Verification
- 在 Lifecycle 区域测试方法绑定/取消绑定/切换
- 在 Watchers 区域测试：添加 watcher → 设置 source path → 绑定 handler → toggle enabled
- 在 Component Events 区域测试 onClick 等事件绑定
- 确认下拉菜单不闪烁（不使用 LexicalTypeaheadMenuPlugin）
