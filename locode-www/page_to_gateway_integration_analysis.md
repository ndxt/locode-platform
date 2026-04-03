# 架构分析与实现备忘：前端页面联调本地网关 (Page <-> Gateway Integration)

## 1. 业务目标与愿景 (Vision)

在无代码/低代码引擎（Locode Platform）的理想开发流中，开发者在同一个沙箱工作区内完成了**页面 UI 布局（Page）**与**业务数据编排（Gateway）**的混合编写。
为了达到极致开发体验，要求在前端 IDE 内部（无须后端服务端干预的情况下），页面在“模拟预览 (Preview)” 时能够直接以极低的延迟无缝执行网关模拟引擎。

**核心准则：**
- **编辑态 (Design Time)**：画布绘制与属性编辑时，不应真正触碰甚至解析 Gateway 逻辑链，而是通过静态 Mock 返回兜底，以保证画板性能与丝滑度。
- **运行态/预览态 (Runtime/Preview)**：响应真实的用户点击等交互时，截获 API 请求，转而在前端实例化的 V8 `GatewayRuntime` 沙箱中就地“打桩运算”。

---

## 2. 拦截代理方案 (The Interception Architecture)

通过我对 `@shenbi/engine` 底层通讯机制的梳理，我们目前拥有非常优雅的前置条件来完成这个目标。

引擎源码的 `action-executor.ts` (执行链引擎) 在初始化时接受 `ExecutorOptions` 参数：
```typescript
// @shenbi/engine/src/runtime/action-executor.ts
export interface ExecutorOptions {
   fetcher?: typeof fetch;
   // ...
}
```

我们的**“偷天换日”**桥接设计如下：

1. **特定协议路由 (`gateway://xxx.api`)**
   页面设计器开放 `gateway://` 等特定协议路径的挂载。业务前端完全像请求正常 HTTP REST API 一样调用（走系统的 `fetch` action）。
2. **预览态注入高阶 fetcher**
   当整个 IDE 挂载/进入 Page Preview 阶段时，我们在顶层重新对 `usePageRuntime` 传入一个定制的 `mockGatewayFetcher` 控制器。
3. **拦截器路由逻辑**
   - 侦听到 `url.startsWith('gateway://')` 时：
   - IDE 立即借助 `DocumentSessionManager` 从虚拟内存中调出该目标网关文件。
   - `new GatewayRuntime(file)` 初始化。
   - 将 Request (Query, Params, Body) 等包装丢入沙箱。
   - 等待异步运算完成，把得到的 `Result.data` 以假乱真封装成标准的 `new Response(JSON.stringify(Result.data), { status: 200 })` 返回。
   - （如果是**设计/画板态**，拦截器则直接走短路策略，瞬时返回 Mock 脏数据以保证 60fps 的渲染帧率）。

---

## 3. 当前实现阻塞与研判 (Current Codebase Blocker)

> [!WARNING]
> **结论摘要：目前主 IDE 宿主的“实时完整页面运行沙箱”基础底座尚未打通，故方案被前置搁置。**

我们在向 `packages/editor-plugins/page-canvas` 及 `packages/base`（主框架）反向追踪发现：

1. **缺失 Engine 消费端**：
   目前页面的可视化设计仅仅停留在由 `@shenbi/editor-core` 的 `<CanvasSurface>` 托管的一个只读/拖拽容器层面。
2. **Runtime 尚未真正集成**：
   承载了业务逻辑闭环的重量级引擎包 `@shenbi/engine`，当前在主应用里其实仅仅被作为 Gateway 自身的模拟器引用。**页面的 `NodeRenderer` (解析 JSON 转化为真实 React 交互的组件层) 和 `usePageRuntime` 都还没有被引入并注册进我们的预览画布当中。**
3. **无拦截挂载点**：
   正是由于 UI 的 Preview App 容器尚未被实现，我们连页面组件响应用户点击发出的原始 `fetch` 都无法监听到，自然也就无法挂载我们的拦截器。

---

## 4. 下一步行动方向建议 (Next Steps)

按照目前工程化的合理路径拆解，我们需要“蓄势而发”。在重新提审本方案之前，必须先经过如下前置战役：

1. **主战场一：完善 Gateway 自身生态**
   页面呼叫网关前，网关自身需要具备更高的鲁棒性。例如增加 `If-Else 路由节点`、`Script 复杂计算节点` 等。
2. **主战场二：实现 IDE 的 Page Preview Board**
   待开发工作流正式转移到页面编辑器侧时，我们在主应用的预览窗口中把 `@shenbi/engine` 引入跑全。让组件活起来，能发真实网络请求！
3. **主战场三：实施本篇拦截通讯设计**
   在上述两者成熟的一瞬间，按图索骥实现定制 `fetcher`，前后端在浏览器沙箱达成历史会师。

> 该备忘已被完整保存于 Workspace，随时可在未来工作流接入并引爆业务能力。
