## 获取用户

### 接口参数描述

### 示例json 
```json 
{
	"id":"usernkMS5iwN",
	"type":"user",
	"x":200,
	"y":5320,
	"properties":{
		"id":"usernkMS5iwN",
		"type":"user",
		"typeName":"获取用户",
		"isSource":true,
		"isBranch":false,
		"processName":"获取用户",
		"exceptionAsError":true,
		"filterType":"express",
		"userFilter":"D(U)T(tag)"
	},
	"text":{
		"x":200,
		"y":5320,
		"value":"获取用户"
	}
}
```

---

# 用户过滤 (UserFilterOperation)

## 中文名称
用户过滤

## 基本信息
- **类名**: UserFilterOperation
- **操作名称**: USER
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
根据指定的过滤条件从系统中筛选用户信息，支持两种过滤模式：表达式过滤和属性查询。可以根据用户权限进行过滤，常用于用户选择、权限控制和数据过滤等场景。

## 技术实现
- 基于Centit框架的用户过滤引擎(SysUserFilterEngine)
- 支持平台环境集成获取用户信息
- 使用HTML转义和模板表达式处理
- 集成用户权限和机构关系映射

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| id | String | 是 | 输出数据集的唯一标识符 | 无 |
| filterType | String | 否 | 过滤类型：express（表达式）或properties（属性查询） | express |
| userFilter | String | 条件必填 | 用户过滤表达式（filterType为express时必填） | 无 |
| propName | String | 条件必填 | 属性名称（filterType为properties时必填） | 无 |
| propValue | String | 条件必填 | 属性值（filterType为properties时必填） | 无 |

### 过滤类型说明

#### 1. 表达式过滤 (express)
使用用户过滤表达式进行复杂条件查询，支持以下语法：
- **all**: 所有用户
- **currentUser**: 当前登录用户
- **unitUsers**: 指定机构的用户
- **roleUsers**: 指定角色的用户
- **复合表达式**: 使用逻辑操作符组合条件

#### 2. 属性查询 (properties)
根据用户的特定属性精确查询单个用户，支持的属性：
- **loginName**: 登录名
- **regEmail**: 注册邮箱
- **cellPhone**: 手机号
- **userWord**: 用户工号
- **idCardNo**: 身份证号
- **userCode**: 用户代码（默认）

### 输出结果
- **表达式过滤**: 返回用户信息列表，按userOrder排序
- **属性查询**: 返回单个用户信息对象或空数据集

## 使用示例

### 表达式过滤示例

#### 获取所有有效用户
```json
{
    "id": "allUsers",
    "filterType": "express",
    "userFilter": "all"
}
```

#### 获取指定机构用户
```json
{
    "id": "deptUsers",
    "filterType": "express",
    "userFilter": "unitUsers(#{targetUnit})"
}
```

#### 获取指定角色用户
```json
{
    "id": "adminUsers",
    "filterType": "express",
    "userFilter": "roleUsers(ADMIN)"
}
```

#### 复合条件过滤
```json
{
    "id": "filteredUsers",
    "filterType": "express",
    "userFilter": "unitUsers(#{dept}) and roleUsers(MANAGER)"
}
```

### 属性查询示例

#### 根据登录名查询用户
```json
{
    "id": "userByLogin",
    "filterType": "properties",
    "propName": "loginName",
    "propValue": "#{loginName}"
}
```

#### 根据邮箱查询用户
```json
{
    "id": "userByEmail",
    "filterType": "properties",
    "propName": "regEmail",
    "propValue": "user@example.com"
}
```

#### 根据手机号查询用户
```json
{
    "id": "userByPhone",
    "filterType": "properties",
    "propName": "cellPhone",
    "propValue": "13800138000"
}
```

#### 根据身份证号查询用户
```json
{
    "id": "userById",
    "filterType": "properties",
    "propName": "idCardNo",
    "propValue": "#{idCard}"
}
```

## 返回数据结构

### 用户信息字段说明
```json
{
    "userCode": "用户代码",
    "userName": "用户姓名",
    "loginName": "登录名",
    "userOrder": "排序号",
    "isValid": "是否有效(T/F)",
    "userState": "用户状态",
    "primaryUnit": "主机构代码",
    "regEmail": "注册邮箱",
    "cellPhone": "手机号",
    "userWord": "用户工号",
    "idCardNo": "身份证号",
    "userTag": "用户标签",
    "userDesc": "用户描述"
}
```

### 表达式过滤返回示例
```json
[
    {
        "userCode": "U001",
        "userName": "张三",
        "loginName": "zhangsan",
        "isValid": "T",
        "primaryUnit": "DEPT001"
    },
    {
        "userCode": "U002",
        "userName": "李四",
        "loginName": "lisi",
        "isValid": "T",
        "primaryUnit": "DEPT001"
    }
]
```

## 权限控制

### 基于用户权限过滤
当用户登录时，系统会根据用户的数据权限自动过滤：
- 用户只能查看有权限的用户信息
- 自动应用数据权限规则
- 支持跨机构用户数据访问控制

### 匿名用户处理
对于未登录用户，系统提供基础的用户信息过滤。

## 注意事项

1. **权限安全**: 用户过滤会自动应用当前用户的数据权限
2. **有效性过滤**: 表达式过滤只返回有效状态(isValid='T')的用户
3. **性能优化**: 大量用户数据会进行内存排序，注意性能影响
4. **表达式安全**: 过滤表达式会进行HTML转义处理
5. **空值处理**: 属性查询找不到用户时返回空数据集
6. **数据一致性**: 返回的用户数据与系统用户表保持同步

## 高级用法

### 动态用户过滤
```json
{
    "id": "dynamicUsers",
    "filterType": "express",
    "userFilter": "#{userFilterExpression}"
}
```

### 基于业务规则过滤
```json
{
    "id": "businessUsers",
    "filterType": "express",
    "userFilter": "userTag contains '#{businessType}' and unitUsers(#{businessUnit})"
}
```

### 模板属性查询
```json
{
    "id": "templateUser",
    "filterType": "properties",
    "propName": "#{searchField}",
    "propValue": "#{searchValue}"
}
```

## 错误处理

- **表达式异常**: 用户过滤表达式语法错误
- **权限异常**: 用户无权限访问指定用户信息
- **数据异常**: 用户数据不存在或已删除
- **模板异常**: 模板变量解析失败
- **属性异常**: 指定的属性名称不支持

## 依赖项
- Centit框架用户过滤引擎
- 平台环境服务(PlatformEnvironment)
- 代码仓库工具(CodeRepositoryUtil)
- 用户机构映射翻译器(UserUnitMapTranslate)

## 相关操作
- UnitFilterOperation: 机构过滤操作
- DataDictionaryOperation: 数据字典操作
- SessionDataOperation: 会话数据操作

## 应用场景
- 用户选择下拉框
- 审批人员选择
- 任务分配用户列表
- 数据权限过滤
- 工作流参与人员选择
- 用户信息查询