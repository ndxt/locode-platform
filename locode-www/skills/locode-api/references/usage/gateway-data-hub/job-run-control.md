# 控制作业运行 — Usage

## 说明

- `cancel` 对 PENDING/RUNNING 原子写 CANCELLED；agent scanner/token 在既有 DDE 检查点协作停止。终态重复取消是幂等 no-op。
- `rerun` 只接受 SUCCESS/FAILED/CANCELLED，活动实例会拒绝；新实例使用新 runId/dedupe，不复制旧 progress。
- `pause`/`resume` 明确不支持，不改状态、不在 contract 中提供选项，也没有假 UI。
