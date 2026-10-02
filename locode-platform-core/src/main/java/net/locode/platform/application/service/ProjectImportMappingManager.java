package net.locode.platform.application.service;

import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.po.ApplicationImportMapping;

import java.util.List;

/** 仅管理来源映射；授权、选择、领域写入、项目计数和操作回执由外层导入事务管理。 */
public interface ProjectImportMappingManager {
    List<ResolvedMapping> resolveMappings(String applicationId, String expectedProjectIdentity, String sourceProjectIdentity,
                                         List<ImportMappingObjectKey> sourceKeys, ProjectImportMappingTargetLoader targetLoader);

    /** 只能在完整导入事务的末尾调用；无预检写入，不自行开启独立事务。 */
    void recordMappings(String applicationId, String expectedProjectIdentity, String sourceProjectIdentity,
                        String operationId, List<MappingWrite> writes, ProjectImportMappingTargetLoader targetLoader);

    record ResolvedMapping(ImportMappingObjectKey sourceKey, ApplicationImportMapping mapping,
                           String currentTargetDigest, boolean targetChanged) { }

    record ExpectedMapping(String mappingId, String lastSourceDigest, String lastImportedTargetDigest, String lastOperationId) {
        public static ExpectedMapping of(ApplicationImportMapping mapping) {
            return new ExpectedMapping(mapping.getMappingId(), mapping.getLastSourceDigest(),
                    mapping.getLastImportedTargetDigest(), mapping.getLastOperationId());
        }
    }

    /** expectedMapping=null 只允许首次映射；更新必须保持原目标键及模式。 */
    record MappingWrite(ImportMappingObjectKey sourceKey, ImportMappingObjectKey targetKey, String mappingMode,
                        String sourceDigest, String targetDigest, ExpectedMapping expectedMapping, boolean confirmedUpdate,
                        String sourceId) { }
}
