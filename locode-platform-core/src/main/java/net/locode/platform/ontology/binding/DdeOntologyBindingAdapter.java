package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * DDE API 绑定适配器（ONT-M2-002，2026-09-09 重定位）：
 * 不做语义猜测——动作的生成归 AI Agent（以本体为输入），本适配器只提供两类事实服务：
 * 1. 存量实现清单：模块内已有 DDE API 的事实字段（optApiId/名称/描述/路由/任务类型），
 *    供逆向建模时 Agent 选择绑定，避免重复造轮子（工件复用率指标）；
 * 2. 绑定对账：校验动作声明的实现真实存在（ONT-IMPL-401 的数据源），
 *    支撑漂移检测与影响分析。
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

    /**
     * 绑定对账：optApiId 是否真实存在且未删除（实现契约校验的数据源）
     */
    @Transactional(readOnly = true)
    public boolean isImplementationAvailable(String optApiId) {
        if (StringUtils.isBlank(optApiId)) {
            return false;
        }
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        return api != null && !api.isDeleted()
                && !"F".equalsIgnoreCase(api.getOptStatus())
                && api.getPublishTime() != null;
    }

    /**
     * 读取归一化实现契约；API 不存在时返回 null。
     */
    @Transactional(readOnly = true)
    public JSONObject getApiContract(String optApiId) {
        if (StringUtils.isBlank(optApiId)) {
            return null;
        }
        return contractMapper.toContract(optApiInfoDao.getObjectById(optApiId));
    }

    /** Node identity only: this does not turn a node into an independently callable API. */
    @Transactional(readOnly = true)
    public boolean isNodeAvailable(String optApiId, String nodeId) {
        if (StringUtils.isAnyBlank(optApiId, nodeId)) { return false; }
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        if (api == null || api.isDeleted() || "F".equalsIgnoreCase(api.getOptStatus())
                || api.getPublishTime() == null || api.getDataOptDescJson() == null) { return false; }
        Object rawNodes = api.getDataOptDescJson().get("nodes");
        if (!(rawNodes instanceof JSONArray nodes)) { return false; }
        for (Object rawNode : nodes) {
            if (rawNode instanceof JSONObject node && nodeId.equals(node.getString("id"))) { return true; }
        }
        return false;
    }

    /**
     * 绑定版本快照文本：API 最近发布时间的字符串形式（漂移对比用），API 不存在返回 null
     */
    @Transactional(readOnly = true)
    public String getApiPublishTimeText(String optApiId) {
        if (StringUtils.isBlank(optApiId)) {
            return null;
        }
        java.util.Date publishTime = optApiInfoDao.getApiPublishTime(optApiId);
        return publishTime == null ? null : String.valueOf(publishTime.getTime());
    }
}
