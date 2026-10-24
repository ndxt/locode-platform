package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONObject;

/** Native workflow definitions and tenant assignment evidence, independent of .flow drafts. */
public interface FlowModuleContextManager {
    JSONObject readModuleContext(String moduleId);

    JSONObject updateModuleContext(String moduleId, JSONObject input, String userCode);

    JSONObject readAssignmentContext(String moduleId, String unitCode, String roleType, String roleCode);

    JSONObject updateOrganizationDictionary(String moduleId, JSONObject input);
}
