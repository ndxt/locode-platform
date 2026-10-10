package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.extend.PythonRuntimeContext;
import com.oracle.truffle.js.scriptengine.GraalJSScriptEngine;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;

import org.apache.commons.lang3.StringUtils;
import org.graalvm.polyglot.Context;
import org.graalvm.polyglot.Engine;

public class RunScriptOperation implements BizOperation {

    private static class JavaScriptEngineHolder {
        // 编译基础设施在进程内共享；每次调用仍使用独立、可关闭的脚本上下文。
        private static final Engine ENGINE = Engine.create("js");
    }

    GraalJSScriptEngine createJavaScriptEngine() {
        return GraalJSScriptEngine.create(JavaScriptEngineHolder.ENGINE,
            Context.newBuilder("js").allowAllAccess(true).allowHostClassLookup(name -> true));
    }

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
     * @throws Exception 脚本编译、执行或结果转换失败
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String scriptType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "scriptType", "js");
        String scriptText = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "scriptText", "");
        if (StringUtils.isBlank(scriptText)) {
            return BizOptUtil.createResponseSuccessData(0);
        }
        Object object;
        if ("python".equals(scriptType)) {
            PythonRuntimeContext runtimeContext = new PythonRuntimeContext();
            runtimeContext.compileScript(scriptText);
            object = runtimeContext.callFunc("runOpt", bizModel);
        } else {
            object = runJavaScript(scriptText, bizModel);
        }
        if (object != null) {
            bizModel.putDataSet(bizOptNode.getId(), object);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }

    private Object runJavaScript(String scriptText, BizModel bizModel) throws Exception {
        try (GraalJSScriptEngine engine = createJavaScriptEngine()) {
            ScriptDataSnapshot snapshot = new ScriptDataSnapshot();
            try {
                engine.eval(scriptText);
                Object result = snapshot.detach(engine.invokeFunction("runOpt", bizModel));
                snapshot.detachModel(bizModel);
                return result;
            } catch (Exception failure) {
                // 异常分支也可能已经向业务模型写入了脚本对象。
                try {
                    snapshot.detachModel(bizModel);
                } catch (RuntimeException cleanupFailure) {
                    failure.addSuppressed(cleanupFailure);
                }
                throw failure;
            }
        }
    }
}
