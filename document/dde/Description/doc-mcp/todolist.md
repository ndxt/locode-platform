# DDE API 接口文档 和 MCP描述文件

目标：在接口设计（生成）过程中 将，API的参数和返回值的结构描述维护到
locode-platform-core/src/main/java/net/locode/platform/dde/po/OptApiInfo.java 和 locode-platform-core/src/main/java/net/locode/platform/dde/po/OptApiDraft.java
的 extProps 字段中

## 接口 extProps 格式
TODO：制定格式规范，参数和输出最好兼容postman格式

## 生成文档
TODO： 根据 接口 中extProps 信息，和接口所属的模块 locode-platform-core/src/main/java/net/locode/platform/application/po/ModuleInfo.java
按照应用生成接口文档， 文档的内容类是 swagger 3.0 供浏览器展示

locode-platform-core/src/main/java/net/locode/platform/dde/controller/ApiMetaController.java 
获取单个接口的文档信息 getApiDocument（已有，但是需要重写）

## 生成供ai助手用的MCP描述文件
接口也在 locode-platform-core/src/main/java/net/locode/platform/dde/controller/ApiMetaController.java 中的/user-tools/*
这个接口是根据用户权限获取 用户所有的接口信息，并生成描述文件
现在的接口全不要重写设计

## 工作
根据上面的描述，请制定相关的规范文档，功能描述文档， 和研发步骤与计划（也形成文档，暂不执行）；所有文档以markdown的格式写入到 document/dde/doc-mcp 目录中
