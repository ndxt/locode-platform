package net.locode.platform.dde.engine;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.framework.common.ResponseData;

/**
 * @author zhf
 */
@FunctionalInterface
public interface BizOperation{
    //int
    ResponseData runOpt(BizModel bizModel, JSONObject bizOptJson, DataOptContext dataOptContext) throws Exception;

}
