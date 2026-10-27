# 137.12 国产环境验证材料（2026-10-22）

- [部署与运维手册](../../Description/loongarch-vastbase-deployment.md)
- [国产环境验证报告](../../Description/loongarch-vastbase-validation-20261022.md)
- [兼容问题与修改记录](../../Description/loongarch-vastbase-compatibility-20261022.md)
- [证据及截图摘要索引](evidence-index.json)

`evidence/` 保存脱敏 JSON 与日志，`screenshots/` 保存实际浏览器截图。最终 5 用户、30 分钟共 8790 次请求，零错误；77 项定向自动回归通过。范围、负例、外部依赖及时间采样限制以验证报告为准。

原生产物位于 `locode-www/release/loongarch-vastbase-20261022`，含程序、部署脚本、初始化材料、精确基线与兼容补丁、公开证据及 SHA256SUMS。运行凭据、浏览器存储、模型密钥、私钥和协调备份单独保管。
