package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.utils.TenantBuiltinCatalogs;

import java.util.List;
import java.util.Set;

/** Tenant-owned dictionary contents and the platform's tenant-context dictionaries have distinct import policies. */
final class ProjectImportCatalogs {
    private ProjectImportCatalogs() { }

    static String tenantContextTarget(JSONObject source, String targetTenant) {
        if (source == null || !"F".equals(source.getString("catalogStyle"))) return null;
        String tenant = source.getString("topUnit"), code = source.getString("catalogCode");
        if (tenant == null || tenant.isBlank() || "system".equals(tenant) || targetTenant == null || targetTenant.isBlank()) return null;
        var definition = TenantBuiltinCatalogs.find(tenant, code);
        return definition == null ? null : targetTenant + definition.suffix();
    }

    static boolean tenantContextMatches(JSONObject source, JSONObject target, String targetTenant) {
        String code = tenantContextTarget(source, targetTenant);
        return code != null && "L".equals(source.getString("catalogType")) && target != null && code.equals(target.getString("catalogCode"))
                && targetTenant.equals(target.getString("topUnit")) && "F".equals(target.getString("catalogStyle"))
                && "L".equals(target.getString("catalogType"));
    }

    static boolean canCreate(JSONObject source) {
        return source != null && ("D".equals(source.getString("catalogStyle")) && Set.of("T", "L").contains(String.valueOf(source.getString("catalogType")))
                || tenantContextTarget(source, source.getString("topUnit")) != null && "L".equals(source.getString("catalogType")))
                && source.get("dataDictionaries") instanceof List<?>;
    }
}
