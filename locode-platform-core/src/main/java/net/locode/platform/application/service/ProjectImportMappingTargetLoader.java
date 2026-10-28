package net.locode.platform.application.service;

import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.po.ApplicationInfo;

import java.util.List;
import java.util.Map;

/** 由实际 typed indexed loader 批量读取目标键、归属、回收状态与领域规范摘要；不得按名称搜索。 */
@FunctionalInterface
public interface ProjectImportMappingTargetLoader {
    Map<ImportMappingObjectKey, TargetProof> loadTargets(ApplicationInfo application, List<ImportMappingObjectKey> keys, boolean currentRead);

    /** 多源绑定许可由具体领域 adapter 确认；它不授予任何覆盖目标内容的权限。 */
    record TargetProof(String topUnit, String applicationId, String projectIdentity, ImportMappingObjectKey key,
                       String contentDigest, boolean deleted, boolean multipleSourceBindingsAllowed, String actualSourceId,
                       boolean existing, boolean authorized) { }
}
