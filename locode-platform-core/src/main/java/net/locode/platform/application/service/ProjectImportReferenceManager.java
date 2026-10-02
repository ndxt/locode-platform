package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

/** 仅预检/原生定义转换；不写数据库、不创建共享资源、不执行DDL或领域发布。 */
public interface ProjectImportReferenceManager {
    Preflight prepareArchiveReferences(String applicationId, String expectedProjectIdentity, ProjectArchivePackage archive,
                                       List<TypedKey> selectedObjectKeys, ProjectImportBindingIndex index,
                                       ProjectImportBindingVerifier verifier, UserInfo user);

    Preflight prepareReferences(String applicationId, String expectedProjectIdentity, List<ProjectImportDefinition> selectedDefinitions,
                                ProjectImportBindingIndex index, ProjectImportBindingVerifier verifier, UserInfo user);

    record Diagnostic(String code, String severity, TypedKey sourceKey, String referencePath, String message) { }
    /** Native conversion evidence for the planner. DRAFT_ONLY is input to a normal domain draft adapter, never permission to persist this PO directly. */
    record ConvertedDefinition(TypedKey sourceKey, TypedKey targetKey, String sourceState, String sourceVersion,
                               String disposition, String nativeType, String bodyJson) {
        public JSONObject body() { return JSON.parseObject(bodyJson); }
        public Object nativeObject() throws ClassNotFoundException { return JSON.parseObject(bodyJson, Class.forName(nativeType)); }
    }
    record Preflight(boolean canExecute, List<ConvertedDefinition> definitions, List<Diagnostic> diagnostics) {
        public Preflight { definitions = List.copyOf(definitions); diagnostics = List.copyOf(diagnostics); }
    }
}
