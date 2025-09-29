## 设置Session

### 接口参数描述

### 示例json 
```json 
{
	"id":"sessiony2sNlzd6",
	"type":"session",
	"x":200,
	"y":5820,
	"properties":{
		"id":"sessiony2sNlzd6",
		"type":"session",
		"typeName":"设置Session",
		"isSource":false,
		"isBranch":false,
		"processName":"设置Session",
		"exceptionAsError":true,
		"dataType":"sessionData",
		"userId":"用户ID userCode字段",
		"sessionData":"{\nsession中的数据内容\n}"
	},
	"text":{
		"x":200,
		"y":5820,
		"value":"设置Session"
	}
}
```

---

# 会话数据操作 (SessionDataOperation)

## 操作名称
会话数据操作

## 操作标识
`session`

## 功能描述
管理用户会话数据，包括登录、登出、踢出其他会话和设置会话数据等功能。支持自定义登录和会话管理。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| dataType | String | 是 | 操作类型 |
| sessionData | String | 部分 | 会话数据（dataType为sessionData时） |
| userId | String | 部分 | 用户标识（dataType为login时） |

### 操作类型说明

| dataType | 说明 |
|----------|------|
| logout | 用户登出，清除会话 |
| kickOthers | 踢出该用户的其他会话 |
| sessionData | 设置自定义会话数据 |
| login | 用户登录（其他值默认为此操作） |

## 使用示例

### 用户登出
```json
{
  "dataType": "logout"
}
```

### 踢出其他会话
```json
{
  "dataType": "kickOthers"
}
```

### 设置会话数据
```json
{
  "dataType": "sessionData",
  "sessionData": "{\"userInfo\":{\"userName\":\"${userName}\",\"userCode\":\"${userCode}\"},\"userRoles\":[\"admin\"]}"
}
```

### 用户登录
```json
{
  "dataType": "login",
  "userId": "${loginName}"
}
```

### 通过用户代码登录
```json
{
  "dataType": "login",
  "userId": "${userCode}"
}
```

### 动态会话数据设置
```json
{
  "dataType": "sessionData",
  "sessionData": "${userSessionData}"
}
```

## 会话数据格式
当设置会话数据时，sessionData应包含用户信息和角色信息：

```json
{
  "userInfo": {
    "userCode": "admin",
    "userName": "管理员",
    "loginName": "admin",
    "email": "admin@example.com",
    "primaryUnit": "DEPT001",
    "currentUnitCode": "DEPT001"
  },
  "userRoles": [
    {
      "roleCode": "ADMIN",
      "roleName": "系统管理员"
    },
    {
      "roleCode": "USER",
      "roleName": "普通用户"
    }
  ]
}
```

## 登录流程
1. **验证用户**：通过userCode或loginName查找用户
2. **加载详情**：从平台环境加载完整用户信息
3. **设置上下文**：建立Spring Security上下文
4. **记录日志**：记录登录信息和会话ID

## 返回值
- **成功操作**：返回状态码1
- **失败操作**：返回状态码0
- **错误情况**：返回错误信息

## 安全特性
1. **会话管理**：与Spring Security集成，提供完整的会话管理
2. **多会话控制**：支持踢出同一用户的其他会话
3. **自定义登录**：支持通过API实现自定义登录逻辑
4. **会话数据**：可以动态设置和更新用户会话信息

## 使用场景

### 单点登录集成
```json
{
  "dataType": "login",
  "userId": "${ssoUserCode}"
}
```

### 权限动态更新
```json
{
  "dataType": "sessionData",
  "sessionData": "{\"userRoles\":${updatedRoles}}"
}
```

### 强制单一会话
```json
{
  "dataType": "kickOthers"
}
```

### 安全登出
```json
{
  "dataType": "logout"
}
```

## 注意事项
1. **权限验证**：登录操作会验证用户是否存在且有效
2. **会话同步**：会话数据会与Spring Security上下文同步
3. **多实例支持**：在集群环境中需要配置会话存储
4. **安全性**：登录操作会记录审计日志
5. **表达式支持**：sessionData和userId参数支持表达式语法
6. **用户查找**：先通过userCode查找，再通过loginName查找用户
7. **会话仓库**：kickOthers操作需要配置CentitSessionRepo
8. **JSON格式**：sessionData必须是有效的JSON格式
9. **覆盖更新**：设置会话数据时会覆盖现有的用户信息和角色
10. **HTTP会话**：logout操作会同时清除HTTP会话