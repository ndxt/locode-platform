# 项目版本与发布

现在系统中一个项目相关的内容，包括以下部分：

1. 设计内容; 包括：页面、接口、流程、表结构 等等
2. 过程与文档； 计划文档、需求文档、本体文档、workspace文档 等等
3. 资源信息（数据）； 相关的数据与服务、数据字典、规则 与权限表达式 （这些都是租户全局的，是引用关系）
4. 配置信息； 业务模块、角色与权限
5. 运行相关的数据： 组织架构、用户信息、用户角色配置、工作流程实例数据、文件
6. 业务数据； 这个是存放在业务专有的数据库中的

其中纳入 git管理内容包括 1~4 中的所有内容（这一期暂时不管5和6的内容）。现在要做两类操作（部分代码已经实现，没有验证）：

一、 git版本管理操作 GitVersionController

1. 将数据库中1~4的内容 以文件的形式 保存到git上，目录结构类似于workspace中的结构，添加文件中没有的内容放在固定的目录中，比如：workspace文件本身，3 和 4 中的信息，workspace中没有的文件，需要设计（现在代码中已经有部分内容，需要分析偏差）
2. 从git的某个版本（时间的）恢复1~4中的信息。

二、应用版本标记与导出和导入工作 ApplicationVersionController

1. 版本的发布，这是会要求按照已发布的内容（表结构中是以元数据为准，页面、接口、流程 以发布状态的为准）导出到git中，并且打一个tag。并记录版本信息
2. 版本导出，根据选择的版本导入（针对上面的文件打一个zip包）
3. 版本导入， 这个是最麻烦的，因为一个导出的版本可能在多个项目中导入，所以需要处理主键替换的问题，这个系统已经有对应的算法，但是这个算法可能在效率和准确性上面都有问题

## git 配置信息

git服务url ：

http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo

git@gitlab.centit.com:ctm/projects/testlocorepo.git

Project Access Tokens ：

[凭据已移入受保护的本地输入；文档不存明文]

## 项目配置中添加 git 相关的配置

locode-platform-core\src\main\java\net\locode\platform\application\po\ApplicationInfo.java
类中的 gitConfig 属性

## 版本与发布

IDE左侧的 导航栏 在 Issues 任务跟踪 下方 项目组员 上方 添加各一个 版本与发布（git）
检索前端页面中是否有对应的页面（以前实现过），我们重新设计，这些页面本身可以清理，但是我们可以借鉴他们的样式，如果没有就不用管。
版本与发布的前端界面设计风格和样式要和其他模块保存一致。

分析 后端接口
locode-platform-core\src\main\java\net\locode\platform\application\controller\GitVersionController.java
locode-platform-core\src\main\java\net\locode\platform\application\controller\ApplicationVersionController.java
这些接口 现在前端应该也没有使用的地方，可以重新设计。

## 现在的任务是

根据文档前面提到的 两类操作 设计一个详细的方案，并对比现有代码制定一个 详细的实施计划。
将方案保存到 document\delopAndVersion\Description目录中， 计划保存到 document\delopAndVersion\process 目录中
等方案得到确认后我们分步实施，因为codex会话时间长效率会降低，所以实施计划中要分步分会话实施不同的部分。
