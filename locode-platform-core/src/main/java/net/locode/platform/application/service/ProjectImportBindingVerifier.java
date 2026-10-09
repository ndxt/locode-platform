package net.locode.platform.application.service;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;
import java.util.Map;

/** 实际目标的批量只读证明：权限、容量、资源能力、原生版本均来自领域数据，不能取自来源包。 */
@FunctionalInterface
public interface ProjectImportBindingVerifier {
    Map<TypedKey, BindingProof> proveBindings(ApplicationInfo application, UserInfo user,
                                           List<ProjectImportDefinition> definitions, List<Binding> bindings);

    /** App VERSION scope后、journal普通读取前锁实际共享依赖；返回本事务current-read证明器。规划不调用。 */
    default ProjectImportBindingVerifier lockForImport(ApplicationInfo application, List<ProjectImportDefinition> definitions, List<Binding> bindings) {
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.binding_invalid"));
    }

    default void lockForRestore(ApplicationInfo application, List<Binding> bindings) {
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.binding_invalid"));
    }

    record BindingProof(TypedKey target, String topUnit, String applicationId, String projectIdentity,
                        boolean authorized, boolean keyCapacityVerified, boolean compatible, boolean existing, boolean deleted, String contentDigest,
                        String allowedAccess, Map<String, String> exactVersions) {
        public BindingProof { exactVersions = exactVersions == null ? Map.of() : Map.copyOf(exactVersions); }
    }
}
