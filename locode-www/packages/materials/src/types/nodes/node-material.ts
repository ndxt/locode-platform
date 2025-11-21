/**
 * # 低代码节点物料（Low-code Node Material）
 *
 * ## 1. 文件用途（File Purpose）
 * - 本文件用于定义低代码平台中的“节点物料（Node Material）”相关类型与约定。
 * - 节点物料在低代码系统中充当可复用的页面/流程构件单元，描述节点的元数据（metadata）、配置（configuration）、输入输出端口（ports）、事件（events）与运行期行为（runtime behavior）。
 * - 统一的节点物料模型有助于规范化研发与扩展，提升在编排（orchestration）、渲染（rendering）与执行（execution）阶段的一致性与可维护性。
 *
 * ## 2. 核心概念（Core Concepts）
 * - “节点物料（Node Material）”：指可被画布（canvas）/流程编排器（orchestrator）创建、配置并实例化的节点的规范化描述，包含展示、交互、数据与运行期特性。
 * - 基本属性（Basic Properties）：
 *   - `id`（必填）节点物料唯一标识（stable id），用于版本演进与引用。
 *   - `type`（必填）节点类型（如 `ui`, `logic`, `data`），指导编排器与渲染器的处理策略。
 *   - `version`（必填）语义化版本（semantic version），用于兼容性与升级判定。
 *   - `title`（必填）人类可读标题，用于在画布与物料面板展示。
 *   - `description`（可选）简要说明，辅助理解用途与限制。
 *   - `category`（可选）分类（如 “表单输入”、“流程控制”、“数据源”），便于物料组织与检索。
 * - 端口（Ports）：
 *   - 输入端口（`inputs`）：声明节点接收的数据或触发信号（signal），包含类型、必需性与约束。
 *   - 输出端口（`outputs`）：声明节点产生的数据或事件，用于与其他节点连接。
 * - 属性（Properties）：
 *   - 运行前可配置的参数集合（schema），用于渲染属性面板与校验（validation）。
 * - 事件（Events）：
 *   - 节点在运行期可派发的事件（如 `onSuccess`, `onError`），支持编排与监听。
 * - 运行期元信息（Runtime Metadata）：
 *   - 包含依赖（dependencies）、执行环境（environment）、副作用（side effects）等信息，指导打包与执行。
 *
 * ## 3. 类型定义规范（Type Definition Guidelines）
 * - 本文件建议使用如下接口（interfaces）进行类型定义（示例）：
 *
 *   ```ts
 *   export interface NodePort {
 *     // 端口唯一名称（用于连接）
 *     name: string;
 *     // 端口数据类型（如 'string' | 'number' | 'boolean' | 'any'）
 *     dataType: string;
 *     // 是否必需（缺失则不允许编排）
 *     required?: boolean;
 *     // 约束条件（例如最小/最大值、枚举）
 *     constraints?: Record<string, unknown>;
 *   }
 *
 *   export interface NodeProperty {
 *     // 属性键（与 schema 字段一致）
 *     key: string;
 *     // 展示标签（用于属性面板）
 *     label: string;
 *     // 值类型（如 'string' | 'number' | 'boolean' | 'object'）
 *     valueType: string;
 *     // 是否必填
 *     required?: boolean;
 *     // 默认值
 *     defaultValue?: unknown;
 *     // 校验规则（validation rules）
 *     rules?: Record<string, unknown>;
 *   }
 *
 *   export interface NodeRuntimeMeta {
 *     // 依赖列表（如 npm 包名及版本）
 *     dependencies?: Record<string, string>;
 *     // 执行环境（browser/node/worker 等）
 *     environment?: 'browser' | 'node' | 'worker' | string;
 *     // 是否存在副作用（side effects）
 *     sideEffects?: boolean;
 *   }
 *
 *   export interface NodeMaterial {
 *     // 唯一标识（必填）
 *     id: string;
 *     // 节点类型（必填）：如 'ui' | 'logic' | 'data'
 *     type: string;
 *     // 语义化版本（必填）
 *     version: string;
 *     // 展示标题（必填）
 *     title: string;
 *     // 描述（可选）
 *     description?: string;
 *     // 分类（可选）
 *     category?: string;
 *     // 输入端口（可选）
 *     inputs?: NodePort[];
 *     // 输出端口（可选）
 *     outputs?: NodePort[];
 *     // 属性定义（可选）
 *     properties?: NodeProperty[];
 *     // 事件定义（可选）
 *     events?: string[];
 *     // 运行期元信息（可选）
 *     runtime?: NodeRuntimeMeta;
 *   }
 *   ```
 *
 * - 字段约束（Constraints）：
 *   - 必填字段：`id`、`type`、`version`、`title`。
 *   - 可选字段：`description`、`category`、`inputs`、`outputs`、`properties`、`events`、`runtime`。
 *   - `version` 建议遵循 SemVer（Semantic Versioning）标准。
 *
 * ## 4. 使用示例（Usage Examples）
 *
 * ```ts
 * // 示例 1：UI 按钮节点（Button Node）
 * const ButtonNode: NodeMaterial = {
 *   id: 'node.button',
 *   type: 'ui',
 *   version: '1.0.0',
 *   title: '按钮',
 *   description: '可点击的 UI 控件，支持点击事件与禁用状态',
 *   category: '表单输入',
 *   inputs: [
 *     { name: 'disabled', dataType: 'boolean', required: false },
 *     { name: 'label', dataType: 'string', required: false }
 *   ],
 *   outputs: [
 *     { name: 'onClick', dataType: 'void' }
 *   ],
 *   properties: [
 *     { key: 'type', label: '按钮类型', valueType: 'string', defaultValue: 'primary' },
 *     { key: 'size', label: '尺寸', valueType: 'string', defaultValue: 'md' }
 *   ],
 *   events: ['onClick'],
 *   runtime: { environment: 'browser', sideEffects: false }
 * };
 *
 * // 示例 2：逻辑条件节点（Conditional Node）
 * const ConditionalNode: NodeMaterial = {
 *   id: 'node.conditional',
 *   type: 'logic',
 *   version: '1.0.0',
 *   title: '条件判断',
 *   description: '根据布尔表达式决定流程走向',
 *   category: '流程控制',
 *   inputs: [ { name: 'condition', dataType: 'boolean', required: true } ],
 *   outputs: [
 *     { name: 'true', dataType: 'signal' },
 *     { name: 'false', dataType: 'signal' }
 *   ],
 *   events: ['onEvaluate'],
 *   runtime: { environment: 'browser', sideEffects: false }
 * };
 * ```
 *
 * ## 5. 注意事项（Notes）
 * - 版本兼容性（Version Compatibility）：同一 `id` 的不同 `version` 应保持向后兼容（backward compatibility），或在编排器中提供安全的迁移策略（migration）。
 * - 与其他模块的交互（Interactions）：
 *   - 与渲染器（renderer）协作：`type` 与 `properties` 决定渲染分支与 UI 表现。
 *   - 与数据层（data layer）协作：`inputs`/`outputs` 定义数据契约（contracts）。
 *   - 与事件系统（event system）协作：`events` 用于派发与监听。
 * - 校验与安全（Validation & Security）：
 *   - 在属性面板与编排阶段应对 `properties` 与 `ports` 做约束校验。
 *   - 禁止在物料定义中硬编码敏感信息（secrets）。
 *
 * @remarks
 * - 注释采用 TSDoc 格式并使用 Markdown 排版；中文为主，关键术语附英文。
 * - 当文件中的接口发生变化时，请同步更新本文档对应章节以保持一致性。
 */
