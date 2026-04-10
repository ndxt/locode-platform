package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.FlowInfo;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 流程定义接口
 */
public interface FlowDefine {

    /**
     * 保存流程定义，内容为JS画的流程描述JSON文件,下面是格式说明：
     * {
     *     nodeList : [
     *      {
     *          nodeId："",
     *          nodeName : "节点名称",
     *          nodeCode : "节点 环节代码，不同版本中应该一致",
     *          stageCode : "阶段代码",
     *          nodeType : "nodeType, 节点类型 A:开始 C:业务节点 D:自动运行节点 R:路由节点 E:同步节点 S:子流程 F:结束",
     *          optType : """optType, 节点操作类别
     *                        nodeType = C 时 A : 指定到到人 B: 动态分配 C: 多人操作（已废弃）
     *                        nodeType = D 时 N：无操作、哑元 S：脚本 M：发送消息 C：接口调用 B：调用Bean包括远程Bean 废弃
     *                        nodeType = R 时 D:分支 E:汇聚  G：多实例节点  H：并行  R：游离
     *                        nodeType = E 时 T：时间触发  M：消息触发
     *                      """,
     *          optCode : "nodeType=C 节点操作页面id nodeType=D && optType=C 接口apiId nodeType=D && optType=M 消息代码",
     *          optParam : "nodeType=C 节点打开页面或者调用接口时的参数",
     *          subFlowCode ："nodeType = S 子流程代码",
     *          roleType : "nodeType=C && optType in AB ：角色类别 GW岗位 XZ行政 BJ办件 RO系统角色 SF内置表达式 EN权限表达式",
     *          roleCode : "nodeType=C && optType in AB && roleType in GW XZ BJ RO SF ：对应的角色代码（表达式ID）",
     *          unitExp : "nodeType=C ：机构表达式",
     *          powerExp : "nodeType=C && optType =A && roleType= EN：权限表达式",
     *          multiInstType : "nodeType=R && optType=G, 多实例类型 D: 根据机构 U: 根据用户  V: 根据变量（未使用或已废弃）",
     *          multiInstParam : "multiInstType=V, 多实例参数, 是一个表达式，（未使用或已废弃） ",
     *          convergeType : "nodeType=R && optType=E, 汇聚类型 A所有都完成，R至少有X完成，L至多有X未完成，V完成比率达到X，E外埠判断",
     *          convergeParam : "convergeType 中的X参数",
     *          limitType ："时间约束类型：I 未设置 N 无 F 每实例固定期限 C 节点固定期限 H 继承其他节点期限",
     *          timeLimit : "limitType in FCH, 时间限制，时间表达式 5D4H30M 天时分,
     *          inheritType : "时间显示继承类型：0：不继承， 1 ：继承前节点 2 ：继承指定节点",
     *          inheritNodeCode : "inheritType=2, 继承的节点nodeCode",
     *          expireOpt: "limitType != N , 超时操作 A调用api N仅通知 O不处理 X挂起 E终止（流程） C完成（强制提交,提交失败就挂起）",
     *          expireCallApi : "expireOpt=A, 超时操作调用的apiId",
     *          warningParam: "提前预警时间，可以是一个 时间表达式，也可以是一个变量，变量格式 {变量表达式}",
     *          noticeType : "预警通知： N 不通知 D 默认通道发送同事，后续会添加不同的通知渠道",
     *          noticeUserExp : "通知用户表达式，空（默认）发送给待办用户，也可以是一个权限表达式",
     *          noticeMessage : "通知消息模版，包含变量{}的字符串模版",
     *          nodeDesc : "nodeDesc, 节点描述",
     *          iconPos : {
     *              x : "100, 节点图标 显示的x坐标",
     *              y : "200, 节点图标 显示的y坐标"
     *          }
     *      }],
     *     transList : [
     *     {
     *          transId : "transId, 流转id，这个法布时会更新",
     *          transName ："流程节点标签，线上显示的文字",
     *          startNodeId : "startNodeId, 流程开始节点id",
     *          endNodeId : "endNodeId, 流程结束节点id",
     *          transCondition ："transCondition, 流程流转条件， 只有在分支和并行节点后有效",
     *          limitType: "可选的时间限制配置， 同节点的limitType",
     *          timeLimit: "5D ： 5天， 同节点的timeLimit",
     *          canIgnore: "false/true, 是否可以忽略这个流转，判断是否时主干分支",
     *          transDesc: "流转描述，描述分支运行说明，不显示",
     *          lineAttrs:{
     *              textPos : {
     *                  x : "100, transName 显示的x坐标",
     *                  y : "200, transName 显示的y坐标"
     *              },
     *              "startPoint": {
     *                "x": 100,
     *                "y": 676
     *              },
     *              "endPoint": {
     *                "x": 100,
     *                "y": 724
     *              },
     *              pointsList:[
     *                  {x:100, y:336},
     *                  {x:200, y:450}
     *              ]
     *          }
     *     }]
     * }
     * @param flowCode 流程代码  0 草稿 &gt; 1 最新版本
     * @param flowDefJson 流程定义描述文件
     */
    void saveDraftFlowDefJson(String  flowCode, JSONObject flowDefJson);

    /**
     * 发布流程，返回当前流程版本号
     */
    int publishFlowDef(String  flowCode);

    /**
     * 获取指定版本流程定义描述文件
     */
    JSONObject getFlowDefJson(String  flowCode, int version);

    /**
     * 禁用某个流程
     */
    void disableFlow(String  flowCode);

    /**
     * 启用某个流程
     */
    void enableFlow(String  flowCode);

    /**
     * 获取指定版本流程定义对象
     */
    FlowInfo getFlowInfo(String flowCode, int version);

    /**
     * 获取流程定义最新版本对象
     */
    FlowInfo getLastVersionFlowInfo(String flowCode);

    /**
     * 保存流程定义对象,(版本只能为0),并且只保存基本信息
     */
    void saveNewFlowDefine(FlowInfo wfDef);

    /**
     * 更新流程定义对象(版本只能为0)
     */
    void updateFlowDefine(FlowInfo wfDef);

    /**
     * 获取某个流程全部版本
     */
    List<FlowInfo> listFlowsByCode(String wfCode, PageDesc pageDesc);

    /**
     * 根据已知的流程业务，查询流程列表，用于显示流程
     * @param filterMap 过滤条件
     * @return 流程列表
     */
    List<FlowInfo> listFlowInfos(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 根据已知的流程业务，用于 下拉框选择，所以要包括通用模块的流程
     * @param moduleId 业务id
     * @return 流程列表
     */
    JSONArray listFlowForSelectedByModule(String moduleId);


    /**
     * 将流程移入回收站
     * @param flowCode 流程代码
     */
    void moveToRecycleBin(String flowCode);

    /**
     * 从回收站张恢复流程
     * @param flowCode 流程代码
     */
    void recoverFromRecycleBin(String flowCode);

    /**
     * 清空回收站， 永久删除应用下的流程
     */
    void deleteFromRecycleBin(String applicationId, Set<String> flowCodes);
    /**
     * 例举所有节点操作类别
     */
    Map<String,String> listAllOptType();
    /**
     * 例举所有节点类别
     */
    Map<String,String> listAllNoteType();


    /**
     * 列举所有角色类别
     */
    Map<String, String> listRoleType();

    /**
     * 列举所有角色
     */
    Map<String, Map<String, String>> listAllRole(String topUnit);

    /**
     * @param stype 角色类别
     * @return 角色名称和类别对应列表
     */
    Map<String, String> listRoleByType(String stype, String topUnit);

    /**
     * @return 内置的流程结构表达式
     */
    Map<String, String> listInsideUnitExp();

    /**
     * 复制流程草稿或版本为一个新的流程
     * @param parameters
     * @return
     */
    String copyWorkFlow(Map<String, Object> parameters);

}
