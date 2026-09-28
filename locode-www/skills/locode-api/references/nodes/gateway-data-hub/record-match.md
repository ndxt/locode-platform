# 记录匹配

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.RecordMatch`
- kind: `record-match`
- nodeType: `record-match`
- category: `gateway-data-hub`
- description: 可解释的相似记录候选匹配，输出加权总分与字段分；不写表、不生成黄金记录

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-hub/record-match.md).

## Config Props

- `leftData`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 左数据集名.变量
- `rightData`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 右数据集名.变量
- `matchFields`: array; required; default=[]; setter=objectList - 匹配字段配置数组；每项指定左右字段、匹配算法和权重；algorithm 可选 exact/normalized/levenshtein/jaroWinkler/contains，默认 exact；weight 默认 1
- `blockingFields`: array; default=[]; setter=objectList - 可选阻断字段数组；先按阻断键过滤右侧候选再精比较，把 O(L×R) 降为 O(L×B)；algorithm 只支持 exact/normalized，默认 exact
- `maxCandidatePairs`: number; default=1000000 - 最多精比较候选对数，默认 1000000，上限 5000000；超过直接失败
- `leftKeyField`: string; default= - 左侧稳定业务键字段；省略时尝试 id/code/key
- `rightKeyField`: string; default= - 右侧稳定业务键字段；省略时尝试 id/code/key
- `includeSourceRecords`: boolean; default=false - 是否在输出中回传左右原始记录，默认 false；敏感数据场景应关闭
- `threshold`: number; default=0.5 - 命中阈值 0~1，默认 0.5；加权总分 >= threshold 视为命中
- `maxCandidatesPerLeft`: number; default=10 - 每个左记录最多输出的命中候选数，默认 10，上限 1000
- `dedupeMode`: boolean; default=false - 同集去重模式；为 true 时跳过右序号 <= 左序号的对（leftData 应与 rightData 相同）
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `left`: 左数据集; array
- `right`: 右数据集; array

### Outputs

- `matched`: 匹配结果; object
