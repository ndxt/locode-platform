package net.locode.platform.dde.engine.impl;

import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service("runOptApi")
public class RunOptApiImpl implements RunOptApi {

    private DataOptResult innerRunApi(IOptApiInfo optApiInfo, DataOptContext optContext){
        return null;
    }
    @Override
    public DataOptResult callOptApi(IOptApiInfo optApiInfo, DataOptContext optContext) {
        return null;
    }

    @Override
    public DataOptResult directCallApi(String apiId, Map<String, Object> queryParams) {
        return null;
    }

    @Override
    public DataOptResult callApiFromAgent(String apiId) {
        return null;
    }
}
