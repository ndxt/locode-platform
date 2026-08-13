# 系统管理完备性验证

这个任务的目标是验证 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system 中关于系统管理的组件（算子）的完备性。
我们的locode平台本身是有一套系统管理页面的， 但是这个是有开发权限的人才能进入，是平台的后端，这个使用人员没有权限进入，并且平台的权限管理体系和应用的权限管理体系不一样，
为了统一管理用户的权限，我们需要为前台的用户开发一套系统管理页面，他们不能直接调用平台的接口，只能调用DDE编排的接口，如果需要做系统管理工作，就需要有系统管理相关的组件。

## 背景
locode 智能低代码研发平台，是我们公司的一个重要产品， 产品的现场参见 document/ai-prompt/model-design/architecture.md 文档。
我们的业务主要集中在企业和政府的办公、生成、审批等领域， 根据我们在这个领域多年的经验，我们终结并整理了API的组件（约97个），
这90多个组件的列表参见 document/ai-prompt/template/optNodeList.json
每个组件的的描述文件参见 locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams 目录
组件的后代代码在 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt 目录中。
组件前端定义文件在 locode-www/packages/schema/contracts/gateway/nodes 目录中
DDE API的摘要文件 document/dde/improve/dde-operator-manifest.json

## 任务的工作

现在我们来验证是否可以用现有的系统管理相关的组件，用我们的DDE平台开发一套系统管理页面。系统管理能力包括：
1. 新增部门
2. 新增用户
3. 修改用户部部门的关系
4. 修改用户权限（配置用户的角色（用户和角色的对应关系）
5. 修改用户的状态（启用、禁用，修改密码）

系统管理不需要包括的功能（就是locode平台有的系统管理功能，但是不开放给前台用户的功能，就是组件中不需要的能力）包括：
1. 定义角色，修改角色和权限的对应关系
2. 用户自行注册，
3. 用户申请加入租户
4. 用户创建租户

根据上面的信息，验证现在系统管理相关的组件是否完备，如果不完备还缺少哪些功能？这些功能是在现有的组件上增强，还是新建组件？ 
我们希望组件不要太多，类似的功能可以集中在一个组件中通过不同的操作方式（配置参数）来实现。

## 结果存现
将分析结果以markdown的格式存放在 document/dde/administration 目录中，文档中包括：
1. 组件完备性分析报告
2. 不足的能力的研发建议（增强现有组件还是研发新组件）
3. 不足能力的研发计划（可以分阶段实施）
4. 新启session执行研发计划的提示词
