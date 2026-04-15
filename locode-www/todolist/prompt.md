# 目录规划

现在locode（基于Agent的低代码研发）平台的前端有点混乱，需要重新规划一下目录结构。
locode前端主要分以下部分：
1， 移动端flutter的壳代码，移动端的策略是 flutter原生的壳+H5页面嵌入（H5页面为低代码平台设计的应用页面 和 IM的前端页面）
2， locode的后台管理，这部分不需要移动端，计划重新整理后放入 admin目录中，对应的重构方案为reconsitution.md中的方案二
3， locode的应用设计器，现在在apps目录中，这部分需要重新整理，这部分代码技术方案不变，是项目的核心，基于agent的低代码研发平台
4， IM 即时通讯应用，计划放入im目录中，即时通讯既要在pc端浏览器中运行也要能够在移动端运行，这部分的研发计划在 ImDevPlan.md
5， 其他的通用组件、物料等等

# 目录规划工作
认证分析现有目录结构，并提出新的目录规划方案，架构目录规划写入到 structure.md
这个作为总体规划具有最高级，如果有必要，可以重写 ImDevPlan.md 中的相关的目录方案
后续我们再来制定 reconsitution.md中的方案二 研发计划 

# 重构ImDevPlan.md方案
现在根据 structure.md 中的目录 和 技术栈规划，重构 ImDevPlan.md 方案，添加具体的计划：
1，分步开发IM即时通讯模块
2， 第一步，先开发用户上线、下线 、 发送消 和聊天界面
3， 第二步，开发用户列表、群组
4， 第三步，开发文件传输、多媒体信息 和 表单信息
根据上面的提议给出具体的开发计划，并添加到 ImDevPlan.md， 请仔细考虑，也可以给出其他分步提议

# 生成IM研发时间安排
在 ImDevPlan.md 末尾添加研发时间安排， 不需要具体的时间，用时长代替，开发人员只有1人+N个agent

# 生成admin重构研发计划

根据 adminRebuild.md 中 方案二 的内容生成研发计划，并将计划写入到 adminRebuildPlan.md中。
 **analyse.md 文件中有现有项目的目录结构说明。** 

注意：

1. 要严格遵循 structure.md 中的目录规划和技术栈约束
2. 技术栈采用和 preview（应用二）一致，这两个应用中可能有共同的访问后端接口（apis） 共同的部分尽量公用，admin特有的部分也要和preview保存一致的风格研发
3. 重构计划也要分阶段，并且重构到admin目录中 和以前的 locode-www/packages/base_vue/ 不重叠，不覆盖着版本
4. 计划中要充分利用AI 和 用旧版本（locode-www/packages/base_vue/）的代码，旧版本不经用来作为重构的输入，还可以用来作为界面测试的参考
5. 添加研发时间安排，时长代替具体的时间，开发人员只有1人+N个agent

——————————下面的内容开发工作的提示词模版——————————

# 即时通讯IM开发

研发需要遵循structure.md 文件中的目录规划，和技术栈规范
文件ImApiDoc.md中是即时通讯后台服务的接口文档
现在要完成计划 ImDevPlan.md 中 Step 1： 的开发工作 
请先制定完整的开发计划，然后分步执行

# 重构admin阶段1开发

analyse.md 文件中为现有项目后台管理模块 packages/base_vue/状况
研发需要遵循structure.md 文件中的目录规划，和技术栈规范
重构的方案是 adminRebuild.md 中的方案二
现在要完成计划 adminRebuildPlan.md 中 阶段 0 的开发工作

请先制定完整的开发计划，然后分步执行

