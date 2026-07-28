package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.dto.FlowCopyCommand;
import net.locode.platform.workflow.po.FlowInfo;

import java.util.List;
import java.util.Map;

/**
 * 流程定义接口
 */
public interface FlowDefine {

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
    void deleteFromRecycleBin(String applicationId, List<String> flowCodes);
    /**
     * 例举所有节点操作类别
     */
    Map<String,String> listAllOptType();
    /**
     * 例举所有节点类别
     */
    Map<String,String> listAllNodeType();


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
     * @param parameters 复制命令（源 flowCode/version 及新 flowName）
     * @return 新流程代码
     */
    String copyWorkFlow(FlowCopyCommand parameters);

}
