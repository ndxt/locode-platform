package net.locode.platform.workflow.service;

import net.locode.platform.system.po.UserInfo;

/** 在办流程版本迁移服务。 */
public interface FlowVersionMigrationService {
    void upgradeFlowVersion(String flowCode, int newVersion, int oldVersion, String topUnit, UserInfo managerUser);
}
