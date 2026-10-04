# P08 既有三项调整：真实失败记录

batch13 / Trace60 trace_051ed59c-96df-4407-90f3-d2b705e48491 真实失败并由 ROOT 中断：9 started、8 completed、1 failed、0 open，159294ms。8 次工具均为 Skill(locode)，回执均 already-in-context；未调用发布 preview/confirm 或作者工具，新发布 0。

ROOT 在第八次后才停止，三次无变化早停门未满足；缺前后 inspect 和本批 native checkpoint 均保留。18 项冻结意图、检查和历史及 12 要求保持；fullItemsExact=false，14 项验证 metadata 变化，状态变化 0，不能声明全项精确相等。

实际成本仅 delta60，SHA 82eeb335d8c7ca5e3cb212bbeb0eae2682e0fb987ebfec930e565662fdbd80da；旧 57/58/59 不重封、不推算缺 usage，全运行 usage 与节省仍 null。原 6/41 子项和 11 字段存储维度通过保留，父项全通过仍 0，15/12/41/20/7/4/11/2 分母不变。

P03 ignored dist serializer 实验确已在 PID13972 加载，TS 源码及 5173 文件未改；这条 Trace 未显示作者或发布收益，不能证明已定位生成根因。v01 时区拒绝、v02 replace 失败及一次 rollback、v03 成功的完整链分别保留。

本记录只覆盖 Trace60 的终态。随后 Trace61 trace_e65a57a6-59ea-4fd8-9c93-9f4bd8a996bd 已真实发生，由 P09 独立登记；本段不将历史“尚未抽验”表述当当前状态。准备 proposal 仅供登记编制，实际证据为独审回执和 delta60。

证据：[P08 实际记录](p08-existing-three-adjustment-review.json)、[P03 运行加载实验](p03-server-transport-experiment-review.json)。未验业务、实例、页面、发布状态均不提升。
