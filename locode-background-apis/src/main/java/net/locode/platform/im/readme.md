
# IM 即时通讯

目标 ： 使用 Spring Boot原生方案 (STOMP over WebSocket) 实现一个即时通讯功能。

## 项目结构
  - src/main/java/com/example/im/controller: 控制层
  - src/main/java/com/example/im/service: 服务层
  - src/main/java/com/example/im/dao: 存储层
  - src/main/java/com/example/im/po: 实体类

## 基础功能
1. 不需要用户组册、也不需要添加好友。 用户信息存储在 net.locode.platform.system.po.UserInfo 中, 同一个topUnit(租户，可以认为是统一个公司)下的用户可以直接聊天。这个功能中不需要考虑权限和好友的可见性问题,可以认为任何人之间都可以直接聊天。
2. 聊天信息存储在 net.locode.platform.im.po.ImMessage 中。
3. 用户可以创建群组，群组信息存储在 net.locode.platform.im.po.ImGroup 中，群组成员关系存储在 net.locode.platform.im.po.ImGroupMember 中。
4. 群聊时群消息存储在同样存储 net.locode.platform.im.po.ImMessage 中，并且给每一个成员存储一条群消息。

## 离线消息发送

离线消息是指针对客户端app（android，ios）的，用户在手机app不在前台（websocket程序可能断开）时，发送的消息，系统采用aliyun的消息推送发送离线消息

