package net.locode.platform.workflow.commons;

import com.centit.support.algorithm.StringBaseOpt;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.Map;

/**
 * Created by codefan on 17-9-11.
 * @author codefan
 *
 * String nodeInstId, String userCode, String grantorCode,
 *                                       String unitCode,
 *                                       Map<Long, Set<String>> nodeUnits, Map<Long, Set<String>> nodeOptUsers
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class SubmitOptOptions extends FlowOptParamOptions {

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

    @Schema(title = "节点业务标签")
    private String nodeOptTag;

    @Schema(title = "节点业务数据")
    private String nodeOptDesc;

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

    public SubmitOptOptions nodeDesc(String optDesc){
        this.nodeOptDesc = optDesc;
        return this;
    }

    public SubmitOptOptions nodeTag(String optTag){
        this.nodeOptTag = optTag;
        return this;
    }

    public void loadFromMap(Map<String, Object> optParams){
        if(optParams == null || optParams.isEmpty()) return;
        if(optParams.containsKey("grantorCode")){
            this.grantorCode = StringBaseOpt.castObjectToString(optParams.get("grantorCode"));
        }
        if(optParams.containsKey("nodeOptTag")){
            this.nodeOptTag = StringBaseOpt.castObjectToString(optParams.get("nodeOptTag"));
        }
        if(optParams.containsKey("nodeOptDesc")){
            this.nodeOptDesc = StringBaseOpt.castObjectToString(optParams.get("nodeOptDesc"));
        }
        super.loadFromMap(optParams);
    }

}
