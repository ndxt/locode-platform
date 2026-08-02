package net.locode.platform.dde.engine;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;

/**
 * DDE 流程执行接口。
 *
 * <p>该接口属于核心运行时，不是第三方算子扩展契约。</p>
 */
public interface BizOptFlowExecutor extends BizOptFlow {

    DataOptResult run(IOptApiInfo apiInfo, DataOptContext dataOptContext) throws Exception;
}
