package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * DDE API 绑定适配器（ONT-M2-002，2026-09-09 重定位）：
 * 模块 API 存量事实清单，供逆向建模与工件复用选择。
 * 本体规则和按需关联核对由前端共享模块执行。
 */
@Service
public class DdeOntologyBindingAdapter {

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private DdeActionContractMapper contractMapper;

    /**
     * 模块 DDE API 存量清单（事实字段，不含语义推断）；无 API 时返回空数组。
     */
    @Transactional(readOnly = true)
    public JSONArray listApiInventory(String moduleId) {
        List<OptApiInfo> apis = optApiInfoDao.listApiWithDefByModuleId(moduleId);
        JSONArray inventory = new JSONArray();
        if (apis == null) {
            return inventory;
        }
        for (OptApiInfo api : apis) {
            if (api.isDeleted()) {
                continue;
            }
            JSONObject item = new JSONObject();
            item.put("optApiId", api.getOptApiId());
            item.put("optName", api.getOptName());
            item.put("optDesc", api.getOptDesc());
            item.put("routeUrl", api.getRouteUrl());
            item.put("taskType", api.getTaskType());
            item.put("apiTag", api.getApiTag());
            item.put("publishTime", api.getPublishTime());
            item.put("optStatus", api.getOptStatus());
            JSONObject contract = contractMapper.toContract(api);
            item.put("parameters", contract.getJSONArray("parameters"));
            item.put("responses", contract.getJSONArray("responses"));
            inventory.add(item);
        }
        return inventory;
    }

}
