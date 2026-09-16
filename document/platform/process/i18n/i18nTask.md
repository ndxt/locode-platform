# 国际化支持（历史任务记录）

> 状态：任务已完成（2026-09-04）。`locode-platform-core` 全量 260 处 `ObjectException`
> 中文消息已改造为 205 个 i18n key，zh_CN / en 双语齐备；getI18nMessage NPE 已修。
> 本文保留作过程记录；**现行规范以
> [CodeStandards.md](../../Description/CodeStandards.md) 的"国际化（i18n）规范"章节为准**
> （该章节同时覆盖前端，且与当前代码核对过）。

## 系统通过 spring 的 MessageSource 来支持国际化

```java
@Bean
public MessageSource messageSource() {
    ReloadableResourceBundleMessageSource ms = new ReloadableResourceBundleMessageSource();
    ms.setUseCodeAsDefaultMessage(true);
    //"classpath:org/springframework/security/messages"
    ms.setBasenames("classpath:i18n/messages");
    ms.setDefaultEncoding("UTF-8");
    return ms;
}
```
所有的继承 BaseController 的类都可以直接使用 getI18nMessage 方法获取国际化资源
其他类使用 net/locode/platform/framework/common/I18nSupport.java 中的静态方法
或者注入 messageSource 调用 getMessage 方法获取国际化资源

## 国际化资源

国际化资源文件放置在 locode-platform-core/src/main/resources/i18n 目录下；默认语言为 zh_CN，编码格式为 UTF-8
目前支持的语言为 zh_CN, en

资源文件按照模块分文件保存：
1. 模块名_语言.properties
2. 模块名 包括： dde、workflow 和 messages（其他的所有模块都放在 messages.properties 文件中）

## 和资源信息配套的错误代码

1. dde对应的错误代码定义在 locode-platform-core/src/main/java/net/locode/platform/dde/utils/DdeRuntimeException.java 中
2. workflow对应的错误代码定义在 locode-platform-core/src/main/java/net/locode/platform/workflow/commons/WorkflowException.java 中
3. 其他的错误代码定义在 locode-platform-adaptor/src/main/java/net/locode/platform/framework/common/ResponseData.java 中

## 历史的任务是

查找工程代码中所有的会返回前台的信息，目前应该都是中文(zh_CN), 请将这些代码全部重构为国际化资源， 对应的文本添加到国际化资源文件中，同时添加英文（默认）的文本，
如果需要添加错误代码，请在错误代码定义类中添加。

**执行任务前先分析相关的文件**
**判断现有的错误代码和提示信息是否合适，如果不合适可以修改**
**这是一个比较大的任务，可以一个模块一个模块的逐步完成**

## 现在的工作（已完成）

对 `/Users/codefan/projects/centit/locode/locode-platform-core` 目录下所有 Java 类中
`throw new ObjectException` 的字符串常量做全量扫描与国际化改造——2026-09-04 完成，
共 260 处、205 个 key，测试断言同步改为 key 片段匹配。
