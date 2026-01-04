package net.locode.platform.dde.engine;


import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;

/**
 * 业务流
 * @author zhf
 */
public interface BizOptFlow {

    void registerOperation(String key, BizOperation opt);

    DataOptResult run(IOptApiInfo apiInfo, DataOptContext dataOptContext) throws Exception;

    //TODO 添加业务逻辑定义格式检查接口？

}
