平台中有两个地方涉及到session数据，一个是api接口中应用的__session_data 还有一个是 数据范围权限表达式中可以引用的数据， 它们两个有点差别。 ## __session_data数据结构 api接口中的__session_data就是一个CentitUserDetails结构体。用一个CentitUserDetails的实例来表示它的格式： ```
{
	userCode : "U0001",
	userInfo : {
			userCode:"U0001",
			userName:"管理员",
			loginName:"admin",
		},
	userSettings: { // 用户参数可以是任意值
		anyKey : "value",....
	},
	userOptList : { // 这个list其实是一个map 有权限的操作代码，key为 true
 		optId : true 
	},
 	userRoles : [ // 用户角色列表
		{ 
			userCode:"U0001",//这个整个列表都是当前用户的是一致的
			roleCode: "R0001" // 角色代码
		},
	],
	loginIp : "127.0.0.1",
	currentStation : { // 用户当前结构
		unitCode : "D0001",
		userStation : "岗位",
 		userRank: "行政职务"
	},
	topUnitCode : "D001", //租户代码
	currentUnitCode :"D001", // 当前机构代码
	userUnits : [ // 用户所有的机构
		{
			unitCode : "D0001",
			userStation : "岗位",
 			userRank: "行政职务"
		},
	]
}
``` ## 数据权限表达式可以应用的session数据 这个和session中的数据几乎一致，只是当时开发时为了引用表达式不要太深做了一些优化。因为标识符中无法对数据进行过滤，所以做了一些转换。 通用用一个实例来表示： ``` {
	currentUser:{ //格式同上面的 userInfo
			userCode:"U0001",
			userName:"管理员",
			loginName:"admin",
		},
	currentUnitCode : "D0001",
        currentUnit : {// 同上面的 currentStation ，这个地方有点不一致
		unitCode : "D0001",
		userStation : "岗位",
 		userRank: "行政职务"
	},
	userRoles：[
		{ 
			userCode:"U0001",//这个整个列表都是当前用户的是一致的
			roleCode: "R0001" // 角色代码
		},
	],
	topUnitCode : "D001", //租户代码
	currentUnitCode :"D001", // 当前机构代码
	userUnits : [ // 用户所有的机构
		{
			unitCode : "D0001",
			userStation : "岗位",
 			userRank: "行政职务"
		},
	],
	rankUnits : { // 这个是一个根据 rank行政级别分类的机构列表
		"职务" : [ {
			unitCode : "D0001",
			userStation : "岗位",
 			userRank: "职务"
		}]
	},
	stationUnits: { // 这个是一个根据 station 岗位分类的机构列表
		"岗位" : [ {
			unitCode : "D0001",
			userStation : "岗位",
 			userRank: "职务"
		}]
	},
	subUnits : [ // 当期机构的下级机构
		{
			unitCode : "D000101",
			userStation : "岗位",
 			userRank: "职务"
		}],
	allSubUnits: [ // 当期机构的所有下级机构，层级
		{
			unitCode : "D0001",
			userStation : "岗位",
 			userRank: "职务"
		},{
			unitCode : "D000101",
			userStation : "岗位",
 			userRank: "职务"
		},{
			unitCode : "D00010101",
			userStation : "岗位",
 			userRank: "职务"
		}],
}
``` 
# 使用