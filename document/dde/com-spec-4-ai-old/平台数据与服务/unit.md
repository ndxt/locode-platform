## 获取机构

### 接口参数描述

### 示例json 
```json 
{
	"id":"unitvf9yFihV",
	"type":"unit",
	"x":200,
	"y":5240,
	"properties":{
		"id":"unitvf9yFihV",
		"type":"unit",
		"typeName":"获取机构",
		"isSource":true,
		"isBranch":false,
		"processName":"获取机构",
		"exceptionAsError":true,
		"unitFilter":"D(U)"
	},
	"text":{
		"x":200,
		"y":5240,
		"value":"获取机构"
	}
}
```

---

# 机构过滤 (UnitFilterOperation)

## 中文名称
机构过滤

## 基本信息
- **类名**: UnitFilterOperation
- **操作名称**: UNIT
- **包路径**: com.centit.dde.bizopt
- **实现接口**: BizOperation

## 功能描述
根据指定的机构过滤表达式，从系统中筛选出符合条件的机构列表。支持基于用户权限的机构过滤，返回的机构按照层级结构进行排序，常用于构建机构选择树或权限控制。

## 技术实现
- 基于Centit框架的机构过滤引擎(SysUnitFilterEngine)
- 支持HTML转义和模板表达式处理
- 使用树形结构排序算法
- 集成用户权限和机构关系映射

## 参数说明

### 输入参数
| 参数名 | 类型 | 必填 | 描述 | 默认值 |
|--------|------|------|------|--------|
| id | String | 是 | 输出数据集的唯一标识符 | 无 |
| unitFilter | String | 是 | 机构过滤表达式（支持模板语法） | 无 |

### 机构过滤表达式语法
支持以下表达式形式：
- **all**: 所有机构
- **currentUnit**: 当前用户所在机构
- **subUnits**: 当前机构的下级机构
- **parentUnit**: 当前机构的上级机构
- **unitType=xxx**: 按机构类型过滤
- **unitGrade=xxx**: 按机构级别过滤
- **复合表达式**: 使用逻辑操作符组合多个条件

### 输出结果
- 成功时返回过滤后的机构信息列表
- 机构列表按照unitOrder排序，并进行树形结构排列
- 每个机构包含完整的UnitInfo信息

## 使用示例

### 获取所有机构
```json
{
    "id": "allUnits",
    "unitFilter": "all"
}
```

### 获取当前用户机构的子机构
```json
{
    "id": "subUnits",
    "unitFilter": "subUnits"
}
```

### 按机构类型过滤
```json
{
    "id": "deptUnits",
    "unitFilter": "unitType=部门"
}
```

### 使用模板表达式
```json
{
    "id": "filteredUnits",
    "unitFilter": "unitType=#{params.unitType} and unitGrade>=#{params.minGrade}"
}
```

### 复合条件过滤
```json
{
    "id": "complexUnits",
    "unitFilter": "(unitType=部门 or unitType=处室) and parentUnit=#{currentUnit}"
}
```

## 返回数据结构

### UnitInfo字段说明
```json
{
    "unitCode": "机构代码",
    "unitName": "机构名称",
    "unitType": "机构类型",
    "unitGrade": "机构级别",
    "unitOrder": "排序号",
    "parentUnit": "上级机构代码",
    "unitPath": "机构路径",
    "unitDesc": "机构描述",
    "unitState": "机构状态",
    "unitTag": "机构标签"
}
```

### 树形结构示例
```json
[
    {
        "unitCode": "ROOT",
        "unitName": "根机构",
        "children": [
            {
                "unitCode": "DEPT01",
                "unitName": "部门1",
                "parentUnit": "ROOT"
            }
        ]
    }
]
```

## 权限控制

### 基于用户权限过滤
当用户登录时，系统会根据用户的机构权限自动过滤：
- 用户只能看到有权限的机构
- 自动应用数据权限规则
- 支持跨机构数据访问控制

### 匿名用户处理
对于未登录用户，系统提供基础的机构信息过滤。

## 注意事项

1. **权限安全**: 机构过滤会自动应用用户权限限制
2. **性能优化**: 大量机构数据会进行内存排序，注意性能影响
3. **表达式安全**: 过滤表达式会进行HTML转义处理
4. **顶级机构**: 支持指定顶级机构范围进行过滤
5. **数据一致性**: 返回的机构数据与系统机构表保持同步
6. **树形结构**: 自动构建父子机构关系树

## 高级用法

### 动态机构过滤
```json
{
    "id": "dynamicUnits",
    "unitFilter": "#{businessData.unitFilter}"
}
```

### 基于业务规则过滤
```json
{
    "id": "businessUnits",
    "unitFilter": "unitTag contains '#{businessType}' and unitState=A"
}
```

### 层级限制过滤
```json
{
    "id": "limitedUnits",
    "unitFilter": "unitGrade between #{minGrade} and #{maxGrade}"
}
```

## 错误处理

- **表达式异常**: 过滤表达式语法错误
- **权限异常**: 用户无权限访问指定机构
- **数据异常**: 机构数据不存在或已删除
- **模板异常**: 模板变量解析失败

## 依赖项
- Centit框架机构过滤引擎
- 代码仓库工具(CodeRepositoryUtil)
- 用户机构映射翻译器(UserUnitMapTranslate)
- HTML转义工具

## 相关操作
- UserFilterOperation: 用户过滤操作
- DataDictionaryOperation: 数据字典操作
- SessionDataOperation: 会话数据操作

## 应用场景
- 机构选择下拉框
- 权限控制列表
- 组织架构展示
- 数据权限过滤
- 工作流机构选择