# 前端DDE API 组件

## Prop中的 description 
这个description属性应该不是描述文本，如果是现在组件属性输入表达中的提示语，那就应该：
1. 将description更改为propLabel
2. 更改locode-www/packages/schema/contracts/gateway/nodes 中的所有组件的description为propLabel，并将文字精简，舍去其中约束性文字，避免文字过长

## Prop 重构
现在locode-www/packages/schema/contracts/gateway/props.ts中有以下属性：
1. 按类型分类
textProp
numberProp
booleanProp
enumProp
objectListProp
stringListProp
mapTableProp
fileProp
charsetProp
colorProp
rightValueProp
variableProp (作为 objectProp 使用)
expressionStringProp （代替templateProp）
typedValueProp  （ anyProp 任意类型的组件，这个可以用 typedValueProp）

2. 其他
readOnlyMirrorProp





## 对locode-www/packages/schema/contracts/gateway/nodes 中的组件进行重构

locode-www/packages/schema/contracts/gateway/nodes 中的组件和locode-ai-support/src/main/resources/template/nodeCallParams 中
的组件参数描述几乎是一一对应的，这次只重构指定部分一一对应的组件。重构方式是阅读已经确认过的部分组件，根据这部分组件的对应关系重构没有确认的部分组件
1. 已经确认过部分组件

append.ts、assignment.ts、call-module.ts、chart-image.ts、check.ts、create-flow.ts、cross-table.ts、csv-read.ts、
csv-write.ts、decipher.ts、define-data.ts、desensitize.ts、dictionary.ts、es-query.ts、 es-write.ts、excel-in.ts、
excel-out.ts、sql-query.ts

2. 需要重构的组件

file-auth.ts、file-check.ts、file-delete.ts file-merge.ts file-save.ts filter.ts  flow-dispatch.ts flow-runtime.ts   
file-load.ts flow-status.ts  ftp-download.ts ftp-upload.ts http.ts index.ts  inter-line.ts intersect.ts  join.ts
log-query.ts log-write.ts map.ts mark-shade.ts metadata.ts  minus.ts notice.ts   obj-read.ts obj-write.ts qr-code.ts
query.ts   redis-read.ts           sql-query.ts            task-manager.ts         user-role-m.ts
redis-write.ts          sql-run.ts              to-pdf.ts               user-role-q.ts
report.ts               sql-write.ts            to-tree.ts              user-unit-m.ts
script.ts               sqlite-in.ts            union.ts                user-unit-q.ts
serial-number.ts        sqlite-out.ts           unit-filter.ts          work-calendar.ts
session-data.ts         start.ts                unit-manager.ts         zip.ts
signature.ts            stat.ts                 update.ts
sort-as-tree.ts         submit-flow.ts          user-filter.ts
sort.ts                 task-list.ts            user-manager.ts


