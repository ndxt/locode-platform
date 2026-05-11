package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.extend.AbstractRuntimeContext;
import com.centit.support.extend.JSRuntimeContext;
import com.centit.support.extend.PythonRuntimeContext;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;

public class RunScriptOperation  implements BizOperation {

    /**
     * type: script
     * 运行脚本 python | js 脚本
     * scriptType: "python | js",
     * scriptText: " ",
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String scriptType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "scriptType", "js");
        String scriptText = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "scriptText", "");
        AbstractRuntimeContext runtimeContext;
        if(StringUtils.isBlank(scriptText)){
            return BizOptUtil.createResponseSuccessData(0);
        }
        if("python".equals(scriptType)){
            // 需要添加 jython-standalone 依赖
            runtimeContext = new PythonRuntimeContext();
        } else {
            runtimeContext = new JSRuntimeContext();
        }
        if (StringUtils.isNotBlank(scriptText)) {
            runtimeContext.compileScript(scriptText);
        }

        Object object = runtimeContext.callFunc("runOpt", bizModel);
        if (object != null) {
            bizModel.putDataSet(bizOptNode.getId(), object);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }
}
