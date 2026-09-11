package net.locode.platform.ontology.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.security.Md5Encoder;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.ontology.dao.OntologyActionIndexDao;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.dao.OntologyObjectIndexDao;
import net.locode.platform.ontology.po.OntologyActionIndex;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.po.OntologyDependency;
import net.locode.platform.ontology.po.OntologyObjectIndex;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.service.OntologyManager;
import net.locode.platform.ontology.service.OntologyValidationService;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.binding.OntologyDriftDetector;
import net.locode.platform.ontology.utils.OntologyIdentity;
import net.locode.platform.ontology.utils.OntologyPublication;
import net.locode.platform.ontology.utils.OntologyDesignReview;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.TreeSet;

/**
 * 本体管理实现。发布流程：合并草稿 → 校验草稿完整性（M1 只做结构级基本检查，
 * 语义校验器 M2 接入）→ 快照 + 索引重建，同事务。
 */
@Service
@Transactional
public class OntologyManagerImpl implements OntologyManager {

    private static final Logger logger = LoggerFactory.getLogger(OntologyManagerImpl.class);

    /** 本体草稿状态值（与 Schema version.state 枚举一致） */
    public static final String STATE_DRAFT = "draft";
    public static final String STATE_PUBLISHED = "published";

    @Autowired
    private OntologyDraftStore draftStore;
    @Autowired
    private OntologyDefineDao ontologyDefineDao;
    @Autowired
    private OntologyObjectIndexDao objectIndexDao;
    @Autowired
    private OntologyActionIndexDao actionIndexDao;
    @Autowired
    private OntologyDependencyDao dependencyDao;
    @Autowired
    private OntologyValidationService ontologyValidationService;
    @Autowired
    private OntologyAccess access;
    @Autowired
    private OntologyDriftDetector driftDetector;

    @Override
    @Transactional(readOnly = true)
    public JSONObject getMergedDraft(String applicationId, String moduleId) {
        access.requireModule(applicationId, moduleId);
        return draftStore.getMergedDraft(applicationId, moduleId);
    }

    /**
     * 保存草稿：lockDocument 行锁 + baseVersion 乐观检查，冲突报 ONT-VER-301
     */
    @Override
    public ApplicationDocument saveDraft(String applicationId, String moduleId, String groupId,
                                         JSONObject definition, long baseVersion, String userCode) {
        if (definition == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体定义不能为空");
        }
        var app = access.requireModule(applicationId, moduleId, true);
        if (!StringUtils.equals(userCode, access.currentUser())) {
            throw OntologyAccess.denied();
        }
        if (StringUtils.isBlank(groupId)) {
            access.requireScope(definition, app, moduleId);
        }
        draftStore.lockDraft(applicationId, moduleId, null);
        ApplicationDocument document = draftStore.lockDraft(applicationId, moduleId, groupId);
        long currentNumber = readDraftNumber(document.getDocContent());
        if (baseVersion != currentNumber) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "ONT-VER-301 保存冲突：baseVersion " + baseVersion + " 落后于当前草稿版本 " + currentNumber);
        }
        JSONObject version = definition.getJSONObject("version");
        if (version == null) {
            version = new JSONObject();
            definition.put("version", version);
        }
        version.put("number", currentNumber + 1);
        version.put("baseVersion", currentNumber);
        version.put("state", STATE_DRAFT);
        definition.remove("x-publish-review");
        definition.remove(OntologyDesignReview.FIELD);
        draftStore.saveLockedDraft(document, definition, userCode);
        if (StringUtils.isNotBlank(groupId)) {
            ApplicationDocument root = draftStore.lockDraft(applicationId, moduleId, null);
            if (StringUtils.isNotBlank(root.getDocContent())) {
                JSONObject rootDefinition = JSONObject.parseObject(root.getDocContent());
                JSONObject rootVersion = rootDefinition.getJSONObject("version");
                if (rootVersion != null) { rootVersion.put("state", STATE_DRAFT); }
                rootDefinition.remove("x-publish-review");
                rootDefinition.remove(OntologyDesignReview.FIELD);
                draftStore.saveLockedDraft(root, rootDefinition, userCode);
            }
        }
        logger.info("本体草稿已保存: applicationId={}, moduleId={}, groupId={}, number={}",
                applicationId, moduleId, groupId, currentNumber + 1);
        return document;
    }

    /**
     * 发布：合并草稿 → 快照（版本递增、不可变）→ 重建三张索引，同事务
     */
    @Override
    @Transactional(readOnly = true)
    public JSONObject previewPublication(String applicationId, String moduleId) {
        var app = access.requireModule(applicationId, moduleId, true);
        JSONObject revisions = draftStore.getRevisions(applicationId, moduleId);
        JSONObject draft = draftStore.getMergedDraft(applicationId, moduleId);
        if (draft == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "未找到模块本体草稿");
        }
        JSONObject merged = JSONObject.parseObject(draft.toJSONString());
        access.requireScope(merged, app, moduleId);
        List<OntologyDiagnostic> diagnostics = new ArrayList<>(ontologyValidationService.validate(merged));
        if (!(merged.get("objects") instanceof JSONArray objects) || objects.isEmpty()) {
            diagnostics.add(new OntologyDiagnostic("error", "ONT-PUB-601", "objects",
                    "本体定义缺少对象（objects 为空）", "OntologyManager"));
        }
        if (!ontologyValidationService.hasBlockingError(diagnostics)) {
            diagnostics.addAll(driftDetector.detectSnapshot(applicationId, moduleId, merged));
        }
        String slug = merged.getString("ontologyId");
        if (StringUtils.isNotBlank(slug) && ontologyDefineDao.hasLegacyIdentity(applicationId, moduleId, slug,
                OntologyIdentity.storageId(app.getTopUnit(), applicationId, moduleId, slug))) {
            diagnostics.add(new OntologyDiagnostic("error", "ONT-VER-303", "ontologyId",
                    "请先执行本体身份迁移，禁止拆分已有发布历史", "OntologyManager"));
        }
        if (!revisions.equals(draftStore.getRevisions(applicationId, moduleId))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ONT-VER-301 草稿已变化，请重新检查");
        }
        merged.put("x-draft-revisions", revisions);
        return OntologyPublication.preview(merged, diagnostics, access.currentUser());
    }

    @Override
    public JSONObject stageDraft(String applicationId, String moduleId, JSONObject expectedRevisions) {
        var app = access.requireModule(applicationId, moduleId, true);
        ApplicationDocument root = draftStore.lockDraft(applicationId, moduleId, null);
        JSONObject merged = draftStore.getMergedDraft(applicationId, moduleId);
        if (merged == null || StringUtils.isBlank(root.getDocContent())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "未找到本体根草稿");
        }
        access.requireScope(merged, app, moduleId);
        JSONObject revisions = draftStore.getRevisions(applicationId, moduleId);
        if (!OntologyDesignReview.sameRevisions(revisions, expectedRevisions)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ONT-VER-301 草稿修订已变化，请重新读取");
        }
        List<OntologyDiagnostic> diagnostics = ontologyValidationService.validate(merged);
        if (ontologyValidationService.hasBlockingError(diagnostics)) {
            ObjectException error = new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体存在阻断诊断，不能暂存评审");
            error.setObjectData(diagnostics);
            throw error;
        }
        JSONObject receipt = OntologyDesignReview.stage(merged, revisions, access.currentUser());
        saveReview(root, receipt, "staged");
        return receipt;
    }

    @Override
    public JSONObject approveDraft(String applicationId, String moduleId, String reviewId,
                                   String contentHash, String comment) {
        var app = access.requireModule(applicationId, moduleId, true);
        ApplicationDocument root = draftStore.lockDraft(applicationId, moduleId, null);
        JSONObject merged = draftStore.getMergedDraft(applicationId, moduleId);
        if (merged == null || StringUtils.isBlank(root.getDocContent())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "未找到本体根草稿");
        }
        access.requireScope(merged, app, moduleId);
        JSONObject receipt = OntologyDesignReview.approve(merged, draftStore.getRevisions(applicationId, moduleId),
                reviewId, contentHash, access.currentUser(), comment);
        saveReview(root, receipt, "approved");
        return receipt;
    }

    private void saveReview(ApplicationDocument root, JSONObject receipt, String state) {
        JSONObject definition = JSONObject.parseObject(root.getDocContent());
        definition.put(OntologyDesignReview.FIELD, receipt);
        definition.getJSONObject("version").put("state", state);
        definition.remove("x-publish-review");
        draftStore.saveLockedDraft(root, definition, access.currentUser());
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getGenerationContext(String applicationId, String moduleId) {
        var app = access.requireModule(applicationId, moduleId, true);
        JSONObject revisions = draftStore.getRevisions(applicationId, moduleId);
        JSONObject merged = draftStore.getMergedDraft(applicationId, moduleId);
        if (merged == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "未找到本体草稿");
        access.requireScope(merged, app, moduleId);
        OntologyDesignReview.requireApproved(merged, revisions);
        if (!revisions.equals(draftStore.getRevisions(applicationId, moduleId))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ONT-VER-301 草稿已变化，请重新读取");
        }
        // Explicit developer-only design context; never reuse the business definition discovery endpoint.
        return JSONObject.of("kind", "reviewed-design-generation-context", "runnable", false,
                "definition", JSONObject.parseObject(merged.toJSONString()), "draftRevisions", revisions,
                "contentHash", OntologyDesignReview.hash(merged),
                "remainingChecks", List.of("candidate-business-confirmation", "artifact-validation",
                        "implementation-permission", "runtime-preconditions", "execution-acceptance"));
    }

    @Override
    public OntologyDefine publishOntology(String applicationId, String moduleId, String userCode) {
        return publishOntology(applicationId, moduleId, userCode, null);
    }

    @Override
    public OntologyDefine publishOntology(String applicationId, String moduleId, String userCode,
                                           String confirmationToken) {
        var app = access.requireModule(applicationId, moduleId, true);
        if (!StringUtils.equals(userCode, access.currentUser())) {
            throw OntologyAccess.denied();
        }
        draftStore.lockDraft(applicationId, moduleId, null);
        JSONObject merged = draftStore.getMergedDraft(applicationId, moduleId);
        if (merged == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "未找到模块 " + moduleId + " 的本体草稿");
        }
        String ontologyId = merged.getString("ontologyId");
        if (StringUtils.isBlank(ontologyId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体定义缺少 ontologyId");
        }
        access.requireScope(merged, app, moduleId);
        ontologyId = OntologyIdentity.storageId(app.getTopUnit(), applicationId, moduleId, ontologyId);
        // Both publish overloads require the same reviewed content and group revisions.
        // Check before adding publication metadata, which is not part of the reviewed draft.
        OntologyDesignReview.requireApproved(merged, draftStore.getRevisions(applicationId, moduleId));
        if (ontologyDefineDao.hasLegacyIdentity(applicationId, moduleId, merged.getString("ontologyId"), ontologyId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "ONT-VER-303 请先执行本体身份迁移，禁止拆分已有发布历史");
        }
        JSONArray objects = merged.getJSONArray("objects");
        if (objects == null || objects.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体定义缺少对象（objects 为空）");
        }
        // 发布门禁：error 级诊断阻断发布（诊断列表放入 objectData 供前端展示）；
        // warning 复核回执绑定当前内容与分组修订，info 仅提示
        List<OntologyDiagnostic> diagnostics = ontologyValidationService.validate(merged);
        if (!ontologyValidationService.hasBlockingError(diagnostics)) {
            diagnostics.addAll(driftDetector.detectSnapshot(applicationId, moduleId, merged));
        }
        merged.put("x-draft-revisions", draftStore.getRevisions(applicationId, moduleId));
        OntologyPublication.enforce(merged, diagnostics, confirmationToken, userCode);
        if (ontologyValidationService.hasBlockingError(diagnostics)) {
            ObjectException exception = new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "本体定义存在 " + (int) diagnostics.stream()
                            .filter(d -> OntologyDiagnostic.SEVERITY_ERROR.equals(d.getSeverity())).count()
                            + " 个 error 级诊断，阻断发布");
            exception.setObjectData(diagnostics);
            throw exception;
        }
        JSONObject scope = merged.getJSONObject("scope");
        String topUnit = scope == null ? null : scope.getString("topUnit");
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体定义缺少 scope.topUnit");
        }

        int version = ontologyDefineDao.nextVersion(ontologyId);
        JSONObject publishedVersion = merged.getJSONObject("version");
        publishedVersion.put("number", version);
        publishedVersion.put("state", STATE_PUBLISHED);
        publishedVersion.put("dependencyHash", computeDependencyHash(merged));
        OntologyDefine define = new OntologyDefine();
        define.setOntologyId(ontologyId);
        define.setVersion(version);
        define.setTopUnit(topUnit);
        define.setApplicationId(applicationId);
        define.setModuleId(moduleId);
        define.setPublishState(OntologyDefine.PUBLISH_STATE_PUBLISHED);
        define.setDefinitionJson(merged.toJSONString());
        define.setDependencyHash(computeDependencyHash(merged));
        JSONObject defaultDraft = draftStore.getDefaultDraft(applicationId, moduleId);
        if (defaultDraft != null) {
            define.setSourceDraftId(ApplicationDocument.buildDocId(
                    applicationId, moduleId, OntologyDraftStore.DOC_TYPE, null));
        }
        define.setPublishedBy(userCode);
        define.setPublishTime(new Date());
        ontologyDefineDao.saveDefine(define);

        rebuildIndexes(ontologyId, version, merged);
        markDraftPublished(applicationId, moduleId, userCode);
        logger.info("本体已发布: ontologyId={}, version={}, applicationId={}, moduleId={}",
                ontologyId, version, applicationId, moduleId);
        return define;
    }

    @Override
    @Transactional(readOnly = true)
    public OntologyDefine getLatestPublished(String ontologyId) {
        OntologyDefine define = ontologyDefineDao.getLatestPublished(ontologyId);
        access.requireDefinition(define);
        return define;
    }

    @Override
    @Transactional(readOnly = true)
    public OntologyDefine getPublished(String ontologyId, int version) {
        OntologyDefine define = ontologyDefineDao.getDefine(ontologyId, version);
        access.requireDefinition(define);
        return define;
    }

    @Override
    @Transactional(readOnly = true)
    public List<OntologyDefine> listVersions(String ontologyId) {
        List<OntologyDefine> versions = ontologyDefineDao.listVersions(ontologyId);
        if (versions.isEmpty()) {
            throw OntologyAccess.denied();
        }
        versions.forEach(access::requireDefinition);
        return versions;
    }

    @Override
    @Transactional(readOnly = true)
    public List<OntologyDefine> listLatestPublishedByScope(String applicationId, String moduleId) {
        access.requireModule(applicationId, moduleId);
        java.util.LinkedHashMap<String, OntologyDefine> latest = new java.util.LinkedHashMap<>();
        for (OntologyDefine define : ontologyDefineDao.listPublishedByScope(applicationId, moduleId)) {
            access.requireDefinition(define);
            latest.putIfAbsent(define.getOntologyId(), define);
        }
        return new java.util.ArrayList<>(latest.values());
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getDraftRevisions(String applicationId, String moduleId) {
        access.requireModule(applicationId, moduleId);
        return draftStore.getRevisions(applicationId, moduleId);
    }

    private long readDraftNumber(String draftContent) {
        if (StringUtils.isBlank(draftContent)) {
            return 0L;
        }
        JSONObject version = JSONObject.parseObject(draftContent).getJSONObject("version");
        return version == null ? 0L : version.getLongValue("number");
    }

    private void markDraftPublished(String applicationId, String moduleId, String userCode) {
        ApplicationDocument document = draftStore.lockDraft(applicationId, moduleId, null);
        JSONObject draft = StringUtils.isBlank(document.getDocContent())
                ? null : JSONObject.parseObject(document.getDocContent());
        if (draft == null) {
            return;
        }
        JSONObject version = draft.getJSONObject("version");
        if (version == null) {
            version = new JSONObject();
            draft.put("version", version);
        }
        version.put("state", STATE_PUBLISHED);
        draftStore.saveLockedDraft(document, draft, userCode);
    }

    /**
     * 依赖 hash：收集全部来源绑定的 artifactId@version 快照，排序后取 MD5，
     * 用于发布时的依赖版本固化与后续漂移对比
     */
    private String computeDependencyHash(JSONObject merged) {
        TreeSet<String> snapshots = new TreeSet<>();
        collectSourceSnapshots(merged, snapshots);
        return Md5Encoder.encode(String.join(";", snapshots).getBytes(StandardCharsets.UTF_8));
    }

    private void collectSourceSnapshots(JSONObject merged, TreeSet<String> snapshots) {
        JSONArray objects = merged.getJSONArray("objects");
        if (objects != null) {
            for (int i = 0; i < objects.size(); i++) {
                JSONObject object = objects.getJSONObject(i);
                JSONObject key = object.getJSONObject("key");
                if (key != null) {
                    addSourceSnapshot(snapshots, key.getJSONObject("source"));
                }
                JSONArray properties = object.getJSONArray("properties");
                if (properties != null) {
                    for (int j = 0; j < properties.size(); j++) {
                        addSourceSnapshot(snapshots, properties.getJSONObject(j).getJSONObject("source"));
                    }
                }
            }
        }
        JSONArray links = merged.getJSONArray("links");
        if (links != null) {
            for (int i = 0; i < links.size(); i++) {
                addSourceSnapshot(snapshots, links.getJSONObject(i).getJSONObject("source"));
            }
        }
        JSONArray actions = merged.getJSONArray("actions");
        if (actions != null) {
            for (int i = 0; i < actions.size(); i++) {
                addSourceSnapshot(snapshots, actions.getJSONObject(i).getJSONObject("implementation"));
            }
        }
        collectRequirementSnapshots(merged.getJSONObject("provenance"), snapshots);
    }

    private void collectRequirementSnapshots(JSONObject provenance, TreeSet<String> snapshots) {
        if (provenance == null) {
            return;
        }
        for (String category : new String[]{"objects", "properties", "links", "actions", "lifecycles"}) {
            JSONObject elements = provenance.getJSONObject(category);
            if (elements == null) {
                continue;
            }
            for (String elementId : elements.keySet()) {
                JSONObject entry = elements.getJSONObject(elementId);
                JSONObject requirementRef = entry == null
                        ? null : entry.getJSONObject("requirementRef");
                String requirementId = requirementIdOf(requirementRef);
                if (StringUtils.isNotBlank(requirementId)) {
                    snapshots.add("requirement:" + requirementId + "@"
                            + StringUtils.defaultString(requirementRef.getString("hash")));
                }
            }
        }
    }

    private void addSourceSnapshot(TreeSet<String> snapshots, JSONObject source) {
        if (source == null) {
            return;
        }
        String id = sourceIdOf(source);
        if (StringUtils.isBlank(id)) {
            return;
        }
        snapshots.add(source.getString("kind") + ":" + id + "@"
                + StringUtils.defaultString(source.getString("version"), ""));
        if (StringUtils.isNotBlank(source.getString("checkRuleId"))) {
            snapshots.add("check-rule:" + source.getString("checkRuleId") + "@");
        }
        if (StringUtils.isNotBlank(source.getString("dictionaryCode"))) {
            snapshots.add("dictionary:" + source.getString("dictionaryCode") + "@");
        }
    }

    private String sourceIdOf(JSONObject source) {
        if (source == null) {
            return null;
        }
        for (String field : new String[]{"tableId", "relationId", "optApiId", "flowCode", "pageId"}) {
            String value = source.getString(field);
            if (StringUtils.isNotBlank(value)) {
                return value;
            }
        }
        return null;
    }

    private String provenanceStatus(JSONObject provenance, String category, String elementId) {
        if (provenance == null || elementId == null) {
            return "verified";
        }
        JSONObject categoryMap = provenance.getJSONObject(category);
        if (categoryMap == null) {
            return "verified";
        }
        JSONObject entry = categoryMap.getJSONObject(elementId);
        if (entry == null) {
            return "verified";
        }
        return StringUtils.defaultIfBlank(entry.getString("status"), "verified");
    }

    private String md5(String content) {
        return Md5Encoder.encode(content.getBytes(StandardCharsets.UTF_8));
    }

    private void addDependency(List<OntologyDependency> rows, String ontologyId, int version,
                               String fromType, String fromId, String toType, String toId,
                               String kind, String requiredVersion) {
        if (StringUtils.isBlank(toId)) {
            return;
        }
        OntologyDependency row = new OntologyDependency();
        row.setOntologyId(ontologyId);
        row.setVersion(version);
        row.setFromType(fromType);
        row.setFromId(fromId);
        row.setToType(toType);
        row.setToId(toId);
        row.setDependencyKind(kind);
        row.setRequiredVersion(requiredVersion);
        row.setVerificationState("verified");
        rows.add(row);
    }

    private void rebuildIndexes(String ontologyId, int version, JSONObject merged) {
        JSONObject provenance = merged.getJSONObject("provenance");
        List<OntologyObjectIndex> objectRows = new ArrayList<>();
        List<OntologyActionIndex> actionRows = new ArrayList<>();
        List<OntologyDependency> dependencyRows = new ArrayList<>();
        buildObjectIndex(ontologyId, version, merged, provenance, objectRows, dependencyRows);
        buildLinkDependencies(ontologyId, version, merged, dependencyRows);
        buildActionIndex(ontologyId, version, merged, provenance, actionRows, dependencyRows);
        buildLifecycleDependencies(ontologyId, version, merged, dependencyRows);
        buildProjectionDependencies(ontologyId, version, merged, dependencyRows);
        buildRequirementDependencies(ontologyId, version, provenance, dependencyRows);

        objectIndexDao.deleteIndex(ontologyId, version);
        actionIndexDao.deleteIndex(ontologyId, version);
        dependencyDao.deleteIndex(ontologyId, version);
        objectIndexDao.saveIndexBatch(objectRows);
        actionIndexDao.saveIndexBatch(actionRows);
        dependencyDao.saveIndexBatch(dependencyRows);
    }

    private void buildObjectIndex(String ontologyId, int version, JSONObject merged, JSONObject provenance,
                                  List<OntologyObjectIndex> objectRows,
                                  List<OntologyDependency> dependencyRows) {
        JSONArray objects = merged.getJSONArray("objects");
        if (objects == null) {
            return;
        }
        for (int i = 0; i < objects.size(); i++) {
            JSONObject object = objects.getJSONObject(i);
            String objectId = object.getString("id");
            JSONObject key = object.getJSONObject("key");
            JSONArray keyProps = key == null ? null : key.getJSONArray("properties");
            JSONObject keySource = key == null ? null : key.getJSONObject("source");

            OntologyObjectIndex row =
                    new OntologyObjectIndex();
            row.setOntologyId(ontologyId);
            row.setVersion(version);
            row.setObjectId(objectId);
            row.setGroupId(object.getString("group"));
            row.setLabel(object.getString("displayName"));
            row.setKeyProperty(keyProps == null || keyProps.isEmpty() ? null : keyProps.getString(0));
            row.setSourceType(keySource == null ? null : keySource.getString("kind"));
            row.setSourceId(sourceIdOf(keySource));
            row.setState(provenanceStatus(provenance, "objects", objectId));
            row.setContentHash(md5(object.toJSONString()));
            objectRows.add(row);

            if (keySource != null) {
                addDependency(dependencyRows, ontologyId, version, "object", objectId,
                        keySource.getString("kind"), sourceIdOf(keySource),
                        "source", keySource.getString("version"));
            }
            buildPropertyDependencies(ontologyId, version, object, objectId, dependencyRows);
            JSONArray policyRefs = object.getJSONArray("policyRefs");
            if (policyRefs != null) {
                for (int j = 0; j < policyRefs.size(); j++) {
                    addDependency(dependencyRows, ontologyId, version, "object", objectId,
                            "policy", policyRefs.getString(j), "policy", null);
                }
            }
        }
    }

    private void buildPropertyDependencies(String ontologyId, int version, JSONObject object,
                                           String objectId, List<OntologyDependency> dependencyRows) {
        JSONArray properties = object.getJSONArray("properties");
        if (properties == null) {
            return;
        }
        for (int i = 0; i < properties.size(); i++) {
            JSONObject property = properties.getJSONObject(i);
            String fromId = objectId + "." + property.getString("id");
            JSONObject source = property.getJSONObject("source");
            if (source != null && StringUtils.isNotBlank(source.getString("column"))) {
                addDependency(dependencyRows, ontologyId, version, "property", fromId,
                        "column", source.getString("tableId") + "." + source.getString("column"),
                        "source", source.getString("version"));
                if (StringUtils.isNotBlank(source.getString("checkRuleId"))) {
                    addDependency(dependencyRows, ontologyId, version, "property", fromId,
                            "check-rule", source.getString("checkRuleId"), "reference", null);
                }
            }
            String enumRef = property.getString("enumRef");
            if (StringUtils.isNotBlank(enumRef)) {
                addDependency(dependencyRows, ontologyId, version, "property", fromId,
                        "valueType", enumRef, "reference", null);
            }
            JSONObject computed = property.getJSONObject("computed");
            if (computed != null && StringUtils.isNotBlank(computed.getString("functionRef"))) {
                addDependency(dependencyRows, ontologyId, version, "property", fromId,
                        "function", computed.getString("functionRef"), "reference", null);
            }
        }
    }

    private void buildLinkDependencies(String ontologyId, int version, JSONObject merged,
                                       List<OntologyDependency> dependencyRows) {
        JSONArray links = merged.getJSONArray("links");
        if (links == null) {
            return;
        }
        for (int i = 0; i < links.size(); i++) {
            JSONObject link = links.getJSONObject(i);
            String linkId = link.getString("id");
            addDependency(dependencyRows, ontologyId, version, "link", linkId,
                    "object", link.getString("from"), "reference", null);
            addDependency(dependencyRows, ontologyId, version, "link", linkId,
                    "object", link.getString("to"), "reference", null);
            JSONObject source = link.getJSONObject("source");
            if (source != null && StringUtils.isNotBlank(source.getString("relationId"))) {
                addDependency(dependencyRows, ontologyId, version, "link", linkId,
                        "relation", source.getString("relationId"), "source", source.getString("version"));
            }
        }
    }

    private void buildActionIndex(String ontologyId, int version, JSONObject merged, JSONObject provenance,
                                  List<OntologyActionIndex> actionRows,
                                  List<OntologyDependency> dependencyRows) {
        JSONArray actions = merged.getJSONArray("actions");
        if (actions == null) {
            return;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            String actionId = action.getString("id");
            JSONObject implementation = action.getJSONObject("implementation");
            JSONObject security = action.getJSONObject("security");

            OntologyActionIndex row =
                    new OntologyActionIndex();
            row.setOntologyId(ontologyId);
            row.setVersion(version);
            row.setActionId(actionId);
            row.setTargetObject(action.getString("target"));
            row.setGroupId(action.getString("group"));
            row.setKind(action.getString("kind"));
            row.setRisk(security == null ? null : security.getString("risk"));
            row.setImplementationType(implementation == null ? null : implementation.getString("kind"));
            row.setDiscoverable(action.getBooleanValue("discoverable", true) ? "Y" : "N");
            // Agent 可执行白名单在 M5 权限评估后开放，发布索引默认 N（m0 权限矩阵：高风险默认关闭）
            row.setExecutable("N");
            actionRows.add(row);

            if (implementation != null) {
                if (StringUtils.isNotBlank(implementation.getString("optApiId"))) {
                    addDependency(dependencyRows, ontologyId, version, "action", actionId,
                            "dde-api", implementation.getString("optApiId"),
                            "implementation", implementation.getString("version"));
                }
                if (StringUtils.isNotBlank(implementation.getString("flowCode"))) {
                    addDependency(dependencyRows, ontologyId, version, "action", actionId,
                            "workflow", implementation.getString("flowCode"),
                            "implementation", implementation.getString("version"));
                }
                if (StringUtils.isNotBlank(implementation.getString("functionRef"))) {
                    addDependency(dependencyRows, ontologyId, version, "action", actionId,
                            "function", implementation.getString("functionRef"),
                            "implementation", null);
                }
            }
            if (security != null && StringUtils.isNotBlank(security.getString("policy"))) {
                addDependency(dependencyRows, ontologyId, version, "action", actionId,
                        "policy", security.getString("policy"), "policy", null);
            }
            if (StringUtils.isNotBlank(action.getString("target"))) {
                addDependency(dependencyRows, ontologyId, version, "action", actionId,
                        "object", action.getString("target"), "reference", null);
            }
        }
    }

    private void buildLifecycleDependencies(String ontologyId, int version, JSONObject merged,
                                            List<OntologyDependency> dependencyRows) {
        JSONArray lifecycles = merged.getJSONArray("lifecycles");
        if (lifecycles == null) {
            return;
        }
        for (int i = 0; i < lifecycles.size(); i++) {
            JSONObject lifecycle = lifecycles.getJSONObject(i);
            String lifecycleId = lifecycle.getString("id");
            addDependency(dependencyRows, ontologyId, version, "lifecycle", lifecycleId,
                    "object", lifecycle.getString("object"), "reference", null);
            JSONArray transitions = lifecycle.getJSONArray("transitions");
            if (transitions != null) {
                for (int j = 0; j < transitions.size(); j++) {
                    addDependency(dependencyRows, ontologyId, version, "lifecycle", lifecycleId,
                            "action", transitions.getJSONObject(j).getString("action"), "reference", null);
                }
            }
        }
    }

    private void buildProjectionDependencies(String ontologyId, int version, JSONObject merged,
                                             List<OntologyDependency> dependencyRows) {
        JSONArray projections = merged.getJSONArray("projections");
        if (projections == null) {
            return;
        }
        for (int i = 0; i < projections.size(); i++) {
            JSONObject projection = projections.getJSONObject(i);
            String fromId = StringUtils.defaultIfBlank(projection.getString("object"),
                    projection.getString("lifecycle"));
            if (StringUtils.isBlank(fromId)) {
                fromId = projection.getString("kind");
            }
            if (StringUtils.isNotBlank(projection.getString("pageId"))) {
                addDependency(dependencyRows, ontologyId, version, "projection", fromId,
                        "page", projection.getString("pageId"), "projection", null);
            }
            if (StringUtils.isNotBlank(projection.getString("optApiId"))) {
                addDependency(dependencyRows, ontologyId, version, "projection", fromId,
                        "dde-api", projection.getString("optApiId"), "projection", null);
            }
            if (StringUtils.isNotBlank(projection.getString("flowCode"))) {
                addDependency(dependencyRows, ontologyId, version, "projection", fromId,
                        "workflow", projection.getString("flowCode"), "projection", null);
            }
            JSONArray actions = projection.getJSONArray("actions");
            if (actions != null) {
                for (int j = 0; j < actions.size(); j++) {
                    addDependency(dependencyRows, ontologyId, version, "projection", fromId,
                            "action", actions.getString(j), "projection", null);
                }
            }
        }
    }

    private void buildRequirementDependencies(String ontologyId, int version, JSONObject provenance,
                                              List<OntologyDependency> dependencyRows) {
        if (provenance == null) {
            return;
        }
        for (String category : new String[]{"objects", "properties", "links", "actions", "lifecycles"}) {
            JSONObject elements = provenance.getJSONObject(category);
            if (elements == null) {
                continue;
            }
            String fromType = category.substring(0, category.length() - 1);
            for (String elementId : elements.keySet()) {
                JSONObject entry = elements.getJSONObject(elementId);
                JSONObject requirementRef = entry == null
                        ? null : entry.getJSONObject("requirementRef");
                String requirementId = requirementIdOf(requirementRef);
                if (StringUtils.isNotBlank(requirementId)) {
                    addDependency(dependencyRows, ontologyId, version, fromType, elementId,
                            "requirement", requirementId, "requirement",
                            requirementRef.getString("hash"));
                }
            }
        }
    }

    private String requirementIdOf(JSONObject requirementRef) {
        if (requirementRef == null || StringUtils.isBlank(requirementRef.getString("docId"))) {
            return null;
        }
        String docId = requirementRef.getString("docId");
        String sectionId = requirementRef.getString("sectionId");
        return StringUtils.isBlank(sectionId) ? docId : docId + ":" + sectionId;
    }
}
