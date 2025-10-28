package net.locode.platform.workflow.commons;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

/**
 * Created by codefan on 17-9-11.
 * @author codefan
 *
 * String nodeInstId, String userCode, String grantorCode,
 *                                       String unitCode,
 *                                       Map<Long, Set<String>> nodeUnits, Map<Long, Set<String>> nodeOptUsers
 */
@Data
public class SubmitOptOptions implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "流程名称")
    private String flowOptName;
    /**
     * 流程代码
     */
    @Schema(title = "流程节点实例ID，这个变量是必须的", requiredMode = Schema.RequiredMode.REQUIRED)
    private String nodeInstId;

    /**
     * 授权用户，在作为被授权人时需要
     */
    @Schema(title ="授权用户，在作为被授权人时需要")
    private String grantorCode;


    @Schema(title = "操作参数信息信息")
    private FlowOptParamOptions optOptions;

    public static SubmitOptOptions create(){
        return new SubmitOptOptions();
    }

    public SubmitOptOptions nodeInst(String nodeInstId){
        this.nodeInstId = nodeInstId;
        return this;
    }

    public SubmitOptOptions grantor(String grantorCode){
        this.grantorCode = grantorCode;
        return this;
    }

    public SubmitOptOptions optName(String flowOptName){
        this.flowOptName = flowOptName;
        return this;
    }

    public SubmitOptOptions options(FlowOptParamOptions optOptions) {
        this.optOptions = optOptions;
        return this;
    }
}
