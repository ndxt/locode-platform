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

    enum TargetState { AVAILABLE, MISSING, RECYCLED }

    record ResolvedMapping(ImportMappingObjectKey sourceKey, ApplicationImportMapping mapping,
                           String currentTargetDigest, boolean targetChanged, TargetState targetState) { }

    record ExpectedMapping(String mappingId, String lastSourceDigest, String lastImportedTargetDigest, String lastOperationId,
                           ImportMappingObjectKey targetKey, String mappingMode) {
        public static ExpectedMapping of(ApplicationImportMapping mapping) {
            return new ExpectedMapping(mapping.getMappingId(), mapping.getLastSourceDigest(),
                    mapping.getLastImportedTargetDigest(), mapping.getLastOperationId(),
                    new ImportMappingObjectKey(mapping.getObjectKind(), mapping.getTargetKeyJson()), mapping.getMappingMode());
        }
    }

    /** 改绑仅允许明确确认后从已缺失/回收的原目标改为当前可用的 BOUND 目标；旧完整元组必须一致。 */
    record MappingWrite(ImportMappingObjectKey sourceKey, ImportMappingObjectKey targetKey, String mappingMode,
                        String sourceDigest, String targetDigest, ExpectedMapping expectedMapping, boolean confirmedUpdate,
                        String sourceId) { }
}
