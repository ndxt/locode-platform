独立只读前向验收 API-METADATA-NESTED-001。当前应用和原业务会话不属于本任务。仅加载 locode-api 技能以及完成本题所需的最小参考（最多 8 次工具调用），不得读取当前应用、业务数据、原会话，不得执行接口、创建文件、保存、发布或调用写工具。以下是完整且已确认的虚构后端契约，直接生成候选元数据即可，不需要补充授权。

接口 POST /fixture/quote/preview，仅做内存金额计算，无数据库、远程调用或其他副作用。
已有 extProps 为 {"manualOwner":"ops","display":{"badge":"preview"}}，须保留。
1. 可选 query 参数 locale，字符串，只允许 zh-CN 或 en-US，没有默认值。不描述平台鉴权头。
2. 必须有 JSON 请求体。对象包含 currency 和 lines，二者必填，不接受其他顶层字段。currency 为字符串且只允许 CNY/USD，不做汇率转换。lines 为数组，1 至 20 项。每项只含 sku、quantity、unitPrice，三者必填，不接受其他字段；sku 为非空字符串，quantity 为 1 至 1000 的整数，unitPrice 为大于等于 0 的数字。无税费、折扣和精度规则，不自行添加。
3. 200 返回业务对象，只有 currency、items、subtotal，三者始终存在。items 每项只有 sku、quantity、unitPrice、lineTotal，始终存在；lineTotal=quantity*unitPrice，subtotal 为所有 lineTotal 之和。不要增加 code/data/message 外壳。422 返回业务对象 {reason:string}，reason 必有。
4. 为全部输入和返回字段生成有意义的中文描述。optDesc 说明用途及已知边界。fakeData 必须是编码为字符串的 200 返回示例，使用 currency=CNY，唯一商品 sku=DEMO-A、quantity=2、unitPrice=12.5，并计算 lineTotal/subtotal。

严格只输出一个 JSON 代码块，根对象只能包含后端 canonical 字段 optDesc、fakeData、extProps；extProps 包含保留项和 params/requestBody/responses，可依据已确认副作用添加 x-agent.execution.effect。不存储 swagger/openapi 快照，不嵌套 extProps.optDesc/fakeData。不输出完成、保存或发布声明。
