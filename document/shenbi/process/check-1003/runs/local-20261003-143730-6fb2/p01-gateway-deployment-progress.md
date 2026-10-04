# P01 实际部署完成

原运行 local-20261003-143730-6fb2；本段 I112。构建 HEAD 346a7106c4da07d75e45e17b4303d21f8cd80b2b，原后台 31200 已验证并停止，新后台 34504 使用 JDK17、local-mysql、原私有配置和原 managed key 隐藏启动。三步 force build/install 全部退出0；target、Maven installed、后台嵌入 core JAR 及三个受影响 class 一致。15源码 pins、89清单摘要保持。

8GET 当前身份/登录、IDE/门户代理、T05/T06 ApiDocView通过；5实际依赖链接、3文档模块交付通过。复用24后端/236前端及类型格式已交付证据，没有重复测试、全包重建或八模块矩阵。skipTests不计测试。

首轮4GET因采集器错用Vite /apis前缀失败，正确 /apis/locode 的新8GET通过；失败原件保留。初始wrapper继承了部署前false/文字，独审发现后另存纠正v02，readiness输入和v01不覆盖。

原5173标签未reload/goto，session/settings及18持久账本逐值保持；未调用业务Gateway/run/fake、SQL或流程实例。成本57/I108原文件不改，没有新Trace。整体仍未验，原15/12/41/20/7/4/11/2分母保持。下一段P02仅当前两API合同与消费层。

完整哈希与实际证据见[p01-gateway-deployment-review.json](p01-gateway-deployment-review.json)。
