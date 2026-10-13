package net.locode.platform.workflow.dto;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;

import java.util.*;

/**
 * Created by codefan on 17-9-11.
 * @author codefan
 *
 * String nodeInstId, String userCode, String grantorCode,
 *                                       String unitCode,
 *                                       Map<Long, Set<String>> nodeUnits, Map<Long, Set<String>> nodeOptUsers
 */
@Data
public class FlowOptParamOptions {

    /**
     * 提交（操作）用户
     */
    @Schema(title ="提交（操作）用户")
    private String userCode;

    /**
     * 提交（操作）用户当前单位（机构）
     */
    @Schema(title ="提交（操作）用户当前单位（机构）", requiredMode = Schema.RequiredMode.REQUIRED)
    private String unitCode;

    /**
     * 租户代码，可以为空，如果是空系统会根据 unitCode 获取
     */
    @Schema(title = "当前应用的租户代码，可以为空，如果是空系统会根据 unitCode 获取。")
    private String topUnit;

    /**
     * 流程实例对应的业务名称，用于流程查看式显示
     */
    @Schema(title = "流程名称", requiredMode = Schema.RequiredMode.REQUIRED)
    private String flowOptName;
    /**
     * 流程实例对应的业务主键，用于反向关联
     */
    @Schema(title = "流程对应的业务id")
    private String flowOptId;

    /**
     * 流程实例对应的业务主键，用于反向关联
     */
    @Schema(title = "业务查询标签")
    private String flowOptTag;

    /**
     * 提交后的节点强行指定用户；或者创建流程时指定第一个待办用户
     */
    @Schema(title = "提交后的节点强行指定用户")
    private boolean lockOptUser;

    @Schema(title = "协同工作人员，配合lockOptUser")
    private String workUserCode;

    /**
     * 提交链路关联 ID：由入口（submitOpt/createInstance）从 WorkflowExecutionContext 写入，
     * 贯穿 Inside 递归与操作日志（R-A）；定时任务复用批次 correlationId。
     */
    @Schema(title = "传递的用户code，用于下一步人员指定, " +
            "和 lockFirstOpt 配合使用，如果lockFirstOpt为true并且workUserCode为空则指定为userCode")
    private String correlationId;

    /**
     * 业务变量数据
     */
    @Schema(title = "流程变量")
    private Map<String,Object> variables;

    /**
     * 业务变量数据
     */
    @Schema(title = "流程全局变量")
    private Map<String,Object> globalVariables;
    /**
     * 流程办件角色
     */
    @Schema(title = "流程办件角色")
    private Map<String, List<String>> flowRoleUsers;

    /**
     * 流程机构
     * Map String 机构角色 String（机构代码）
     */
    @Schema(title = "流程办件机构，类似于办件角色")
    private Map<String, List<String>> flowOrganizes;
    /**
     * 后续节点机构
     * Map String (节点的环节代码或者节点代码) String（机构代码）
     */
    @Schema(title = "指定后续节点机构")
    private Map<String, String> nodeUnits;

    /**
     * 后续节点操作人员
     * Map String (节点的环节代码或者节点代码) String（人员代码可以是多个）
     */
    @Schema(title = "指定后续节点操作人员")
    private Map<String, Set<String>> nodeOptUsers;

    @Schema(title = "本地语言")
    private Locale clientLocale;

    @Schema(title = "是否是调试模式")
    private Boolean debugMode;

    @Schema(title = "当前登录用户")
    private UserInfo sessionUser;

    @Schema(title = "当前用户登录信息")
    private LoginInfo loginInfo;

    @Schema(title = "服务端请求审计地址")
    private String requestIp;

    /** Browser login address stays unchanged; token authentication uses the actual request address. */
    public String getAuditLoginIp() {
        return loginInfo == null ? requestIp : loginInfo.getLoginIp();
    }

    public FlowOptParamOptions() {
        this.debugMode = false;
        this.lockOptUser = false;
    }

    public static FlowOptParamOptions create(){
        return new FlowOptParamOptions();
    }

    public FlowOptParamOptions user(String userCode){
        this.userCode = userCode;
        return this;
    }

    public FlowOptParamOptions unit(String unitCode){
        this.unitCode = unitCode;
        return this;
    }

    public FlowOptParamOptions tenant(String topUnit){
        this.topUnit = topUnit;
        return this;
    }

    public FlowOptParamOptions debug(boolean isDebug){
        this.debugMode = isDebug;
        return this;
    }

    public FlowOptParamOptions currentUser(UserInfo user){
        this.sessionUser = user;
        return this;
    }

    public FlowOptParamOptions loginDetail(LoginInfo loginInfo){
        this.loginInfo = loginInfo;
        return this;
    }

    public FlowOptParamOptions addVariable(String name, String value){
        if(this.variables == null){
            this.variables = new HashMap<>();
        }
        this.variables.put(name, value);
        return this;
    }

    public FlowOptParamOptions addGlobalVariable(String name, String value){
        if(this.globalVariables == null){
            this.globalVariables = new HashMap<>();
        }
        this.globalVariables.put(name, value);
        return this;
    }

    public FlowOptParamOptions addFlowRoleUsers(String role, List<String> users){
        if(this.flowRoleUsers == null){
            this.flowRoleUsers = new HashMap<>();
        }
        this.flowRoleUsers.put(role, users);
        return this;
    }

    public FlowOptParamOptions addFlowRoleUser(String role, String user){
        if(this.flowRoleUsers == null){
            this.flowRoleUsers = new HashMap<>();
        }
        List<String> users = this.flowRoleUsers.get(role);
        if(users == null){
            this.flowRoleUsers.put(role, CollectionsOpt.createList(user));
        } else {
            users.add(user);
        }
        return this;
    }

    public FlowOptParamOptions addFlowOrganizes(String role, List<String> units){
        if(this.flowOrganizes == null){
            this.flowOrganizes = new HashMap<>();
        }
        this.flowOrganizes.put(role, units);
        return this;
    }

    public FlowOptParamOptions addFlowOrganize(String role, String unitCode){
        if(this.flowOrganizes == null){
            this.flowOrganizes = new HashMap<>();
        }
        List<String> units = this.flowOrganizes.get(role);
        if(units == null){
            this.flowOrganizes.put(role, CollectionsOpt.createList(unitCode));
        } else {
            units.add(unitCode);
        }
        return this;
    }

    public FlowOptParamOptions setNextNodeUnit(String nextNode, String unitCode){
        if(this.nodeUnits == null){
            this.nodeUnits = new HashMap<>();
        }
        this.nodeUnits.put(nextNode, unitCode);
        return this;
    }

    public FlowOptParamOptions setNextNodeUsers(String nextNode, String ... userCodes){
        if(this.nodeOptUsers == null){
            this.nodeOptUsers = new HashMap<>();
        }
        this.nodeOptUsers.put(nextNode, CollectionsOpt.createHashSet(userCodes));
        return this;
    }

    public FlowOptParamOptions lockOptUser(boolean lockFirstOpt){
        this.lockOptUser = lockFirstOpt;
        return this;
    }

    public FlowOptParamOptions workUser(String workUserCode){
        if(StringUtils.isNotBlank(workUserCode)) {
            this.lockOptUser = true;
            this.workUserCode = workUserCode;
        }
        return this;
    }

    public FlowOptParamOptions optName(String flowOptName){
        this.flowOptName = flowOptName;
        return this;
    }

    public FlowOptParamOptions optTag(String flowOptTag){
        this.flowOptTag = flowOptTag;
        return this;
    }

    public FlowOptParamOptions optId(String flowOptId){
        this.flowOptId = flowOptId;
        return this;
    }

    public void loadFromMap(Map<String, Object> optParams){
        if (optParams == null || optParams.isEmpty()) {
            return;
        }
        for(Map.Entry<String, Object> entry : optParams.entrySet()){
            switch (entry.getKey()) {
                //这部分需要重构到  FlowOptParamOptions 类中
                case "lockOptUser" ->
                    this.setLockOptUser(BooleanBaseOpt.castObjectToBoolean(entry.getValue()));
                case "workUserCode" ->
                    this.setWorkUserCode(StringBaseOpt.castObjectToString(entry.getValue()));
                case "nodeUnits" -> {
                    Map<String, String> nodeUnits = CollectionsOpt.objectMapToStringMap(
                            CollectionsOpt.objectToMap(entry.getValue()));
                    this.setNodeUnits(nodeUnits);
                }
                case "debugMode" ->
                    this.setDebugMode(BooleanBaseOpt.castObjectToBoolean(entry.getValue()));
                case "nodeOptUsers" -> {
                    Map<String, Set<String>> nodeOptUsers = CollectionsOpt.translateMapType(
                            CollectionsOpt.objectToMap(entry.getValue()),
                            StringBaseOpt::objectToString,
                            StringBaseOpt::objectToStringSet);
                    this.setNodeOptUsers(nodeOptUsers);
                }
                default -> { }
            }
        }
    }

    public FlowOptParamOptions copy(FlowOptParamOptions options){
        if (options == null) {
            return this;
        }
        this.setVariables(CollectionsOpt.cloneHashMap(options.getVariables()));
        this.setFlowRoleUsers(CollectionsOpt.cloneHashMap(options.getFlowRoleUsers()));
        this.setGlobalVariables(CollectionsOpt.cloneHashMap(options.getGlobalVariables()));
        this.setNodeUnits(CollectionsOpt.cloneHashMap(options.getNodeUnits()));
        this.setNodeOptUsers(CollectionsOpt.cloneHashMap(options.getNodeOptUsers()));
        this.setFlowOrganizes(CollectionsOpt.cloneHashMap(options.getFlowOrganizes()));
        this.setLoginInfo(options.getLoginInfo());
        this.setRequestIp(options.getRequestIp());
        this.setSessionUser(options.getSessionUser());
        this.setClientLocale(options.getClientLocale());
        this.setUserCode(options.getUserCode());
        this.setUnitCode(options.getUnitCode());
        this.setTopUnit(options.getTopUnit());
        this.setFlowOptName(options.getFlowOptName());
        this.setFlowOptId(options.getFlowOptId());
        this.setFlowOptTag(options.getFlowOptTag());
        this.setLockOptUser(options.isLockOptUser());
        this.setWorkUserCode(options.getWorkUserCode());
        this.setDebugMode(options.getDebugMode());
        this.setCorrelationId(options.getCorrelationId());
        return this;
    }
}
