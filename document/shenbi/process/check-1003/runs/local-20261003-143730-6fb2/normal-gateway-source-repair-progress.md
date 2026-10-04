# Gateway 应用 ID 路由修复检查点

普通 Gateway URL 的应用身份缺失已完成通用源码修正，并通过源码与回归检查。当前契约使用 `/dde/gateway/{encodedApplicationId}{completeNormalizedRouteUrl}`；保留完整 route，包括其已有应用名样式前缀。ApiDocView、MCP 描述和 metadata 均使用该契约，`/dde/run/{apiId}` 保持原义；没有修改路由解析、授权或业务 API 内容。

本次 15 文件包括 3 后端生产文件、5 后端测试、3 前端测试和 4 文档。新增的 App 测试修正只更新两份过时的正式文档/工作区 mock 与两处空态文案，原 header、菜单隔离、认证引导和地址清理断言完整保留。

实际 JDK17 后端 5 类 24 用例通过；新的 applications 全包 26 文件 236 用例通过，末次 typecheck 与三测试文件格式检查均通过。先前 20 项 Swagger 定向测试属于该全包的重叠子集，不另加总。首次误选全包产生的 234 通过、2 失败与首次格式失败仍作为历史保留。

独立审阅：`C:\Users\codef\.locode\agent-acceptance\local-20261003-143730-6fb2\normal-gateway-final15-source-independent-review-20261004-01.json`，SHA256 `de07af7a9acc8ecbe98afd69b2be372eadf644371823c8b51205d235af52a350`。后端证据 SHA256 `5738c54027e0cb7052fd64943c851e194a0a96e8f461d8220e406ea85c9f001b`，最终前端证据 SHA256 `b1fde49d40d244e49e38e2d5b63a4840da0876fbaf672a10fd3fa2100b4a81ee`。

当前结果只覆盖通用源码和回归检查。源码提交/推送及新的部署、运行时身份、登录和代理验证尚待 ROOT 实际执行；没有将 HTTP、浏览器、业务 API、本体或需求整体验收改为通过，原分母保持不变。

截至 2026-10-04T11:34:36.482Z，当前后端仍为历史部署，新的 89 项源码清单尚未加载。最新用户要求改为先编制必要与高收益执行计划，本段收束源码与回归后将部署交由新计划首批执行。
