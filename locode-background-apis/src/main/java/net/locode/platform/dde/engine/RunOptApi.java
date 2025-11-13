package net.locode.platform.dde.engine;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;

import java.util.Map;

public interface RunOptApi {

    DataOptResult callOptApi(IOptApiInfo optApiInfo, DataOptContext optContext);

    DataOptResult directCallApi(String apiId, Map<String, Object> queryParams);

    DataOptResult callApiFromAgent(String apiId);
}
