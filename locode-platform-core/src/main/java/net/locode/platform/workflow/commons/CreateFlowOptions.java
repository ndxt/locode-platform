package net.locode.platform.workflow.commons;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.io.Serial;
import java.io.Serializable;
import java.util.Map;

/**
 * Created by codefan on 17-9-11.
 * @author codefan
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class CreateFlowOptions extends FlowOptParamOptions implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    /**
     * 流程代码
     */
    @Schema(title = "流程定义Code", requiredMode = Schema.RequiredMode.REQUIRED)
    private String flowCode;

    /**
     * 业务的ModuleId 或者 自定义表单得模板id
     */
    @Schema(title = "业务的ModuleId 或者 自定义表单得模板id")
    private String moduleId;

    /**
     * 流程版本号 如果=0 表示用最新版本，
     */
    @Schema(title = "流程版本,可为空")
    private Integer flowVersion;

    /**
     * 作为子流程创建式，对应的父流程节点
     */
    @Schema(title = "父节点ID，作为子流程时有效")
    private String parentNodeInstId;

    /**
     * 作为子流程创建式，对应的父流程节点运行时令牌
     */
    @Schema(title = "父节点运行时令牌")
    private String parentNodeToken;
    /**
     * 流程实例ID，指定创建流程的实例编号，UUID要保证不能冲突
     */
    @Schema(title = "流程实例ID，指定创建流程的实例编号")
    private String flowInstId;

    /**
     * 作为子流程创建式，对应的父流程
     */
    @Schema(title = "父流程ID，作为子流程时有效")
    private String parentFlowInstId;

    @Schema(title = "流程组ID")
    private String flowGroupId;

    /**
     * 设置流程时限
     */
    @Schema(title = "设置流程时限，格式为3D4H30M这样的")
    private String timeLimitStr;


    @Schema(title = "是否跳过第一步，默认为false，如果第一步为路由节点无效")
    private boolean skipFirstNode;

    public static CreateFlowOptions create(){
        return new CreateFlowOptions();
    }

    public CreateFlowOptions flowInst(String flowInstId){
        this.flowInstId = flowInstId;
        return this;
    }

    public CreateFlowOptions flow(String flowCode){
        this.flowCode = flowCode;
        return this;
    }

    public CreateFlowOptions parentFlow(String flowInstId, String nodeInstId, String runToken){
        this.parentFlowInstId = flowInstId;
        this.parentNodeInstId = nodeInstId;
        this.parentNodeToken = runToken;
        return this;
    }

    public CreateFlowOptions group(String flowGroupId){
        this.flowGroupId = flowGroupId;
        return this;
    }

    public CreateFlowOptions module(String moduleId){
        this.moduleId = moduleId;
        return this;
    }

    public CreateFlowOptions version(int version){
        this.flowVersion = version;
        return this;
    }


    public CreateFlowOptions timeLimit(String timeLimitStr) {
        this.timeLimitStr = timeLimitStr;
        return this;
    }

    public void loadFromMap(Map<String, Object> optParams){
        if(optParams == null || optParams.isEmpty()) return;
        for(Map.Entry<String, Object> entry : optParams.entrySet()){
            switch (entry.getKey()) {
                //这部分需要重构到  FlowOptParamOptions 类中
                case "moduleId":
                    this.setModuleId(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "flowVersion":
                    this.setFlowVersion(NumberBaseOpt.castObjectToInteger(entry.getValue()));
                    break;
                case "parentNodeInstId":
                    this.setParentNodeInstId(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "parentFlowInstId":
                    this.setParentFlowInstId(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "flowGroupId":
                    this.setFlowGroupId(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "timeLimitStr":
                    this.setTimeLimitStr(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "skipFirstNode":
                    this.setSkipFirstNode(BooleanBaseOpt.castObjectToBoolean(entry.getValue()));
                    break;
                default:
                    break;
            }
        }
        super.loadFromMap(optParams);
    }
}
