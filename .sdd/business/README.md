# 项目业务扩展

本目录保存仅供当前 SDD 项目使用的业务自定义。企业通用适配器也可以使用相同格式放在 dsh-e2e-dev-sdd 插件的 `business/` 目录，安装一次后供所有项目使用；同名时当前项目配置覆盖插件配置。

- `connectors/`：命令型 Connector 配置。
- `adapters/`：Connector 调用的业务适配器脚本和脚本自己的模块。

适配器从 stdin 接收一个 JSON 请求，只能把一个符合 `dsh-sdd/source-bundle@1` 的 JSON 对象写到 stdout；`items` 至少包含一项，每项形成独立工作单元。主需求公共背景可放在可选的 `root`。日志应写到 stderr。凭证不得提交到仓库，Connector 只声明允许继承的环境变量名。

完整开发说明见 dsh-e2e-dev-sdd 插件的 `docs/business-development-guide.md`。
