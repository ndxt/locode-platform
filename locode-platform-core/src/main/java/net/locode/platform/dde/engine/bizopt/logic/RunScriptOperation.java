package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.common.ObjectException;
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
import org.graalvm.polyglot.PolyglotException;

import javax.script.ScriptException;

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
                throw asScriptBusinessException(failure);
            }
        }
    }

    /**
     * 还原脚本异常的业务消息：GraalJS 把 JS Error 的 toString（形如 "Error: 消息"）作为
     * PolyglotException 的消息，GraalJSScriptEngine 包装为 ScriptException 时再叠加一层，
     * 直接透出会给前端带来 "Error: Error: ..." 双前缀噪音。
     * 脚本内 Java 调用抛出的 ObjectException 原样透传（GraalJSScriptEngine 会将其直接
     * 作为 ScriptException 的 cause）；其余 JS Error 剥掉一层 Error 前缀后包装为
     * ObjectException，由引擎按业务异常输出。TypeError/SyntaxError 等引擎错误消息
     * 自带类型名，保留类型名便于定位，不做剥除。
     *
     * @param failure 脚本执行抛出的异常
     * @return 转换后的业务异常；非 GraalJS 包装异常原样返回
     */
    private static Exception asScriptBusinessException(Exception failure) {
        if (!(failure instanceof ScriptException scriptException)) {
            return failure;
        }
        if (scriptException.getCause() instanceof ObjectException hostException) {
            return hostException;
        }
        if (scriptException.getCause() instanceof PolyglotException polyglot) {
            if (polyglot.isHostException() && polyglot.asHostException() instanceof ObjectException polyglotHost) {
                return polyglotHost;
            }
            String message = polyglot.getMessage() != null ? polyglot.getMessage() : scriptException.getMessage();
            if (message != null && message.startsWith("Error: ")) {
                message = message.substring("Error: ".length());
            }
            return new ObjectException(ResponseData.ERROR_OPERATION, message, failure);
        }
        return failure;
    }
}
