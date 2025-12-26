package net.locode.platform.dde.engine;

import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;

/**
 * @author zhf
 */
@FunctionalInterface
public interface BizOperation{
    //int
    ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception;

}
