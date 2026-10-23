package net.locode.platform.ontology.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.security.Md5Encoder;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.po.OntologyDependency;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.service.OntologyManager;
import net.locode.platform.ontology.utils.OntologyDesignReview;
import net.locode.platform.ontology.utils.OntologyIdentity;
import net.locode.platform.ontology.utils.OntologyDocumentValues;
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
import java.util.Map;
import java.util.TreeSet;

/**
 * 本体管理实现。发布流程：合并草稿 → 权限、修订及评审一致性 → 保存快照与声明依赖索引，同事务。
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
    private OntologyDependencyDao dependencyDao;
    @Autowired
    private OntologyAccess access;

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
        JSONObject version = OntologyDocumentValues.object(definition, "version");
        if (version == null) {
            version = new JSONObject();
            definition.put("version", version);
        }
        version.put("number", currentNumber + 1);
        version.put("baseVersion", currentNumber);
        version.put("state", STATE_DRAFT);
        definition.remove(OntologyDesignReview.FIELD);
        draftStore.saveLockedDraft(document, definition, userCode);
        if (StringUtils.isNotBlank(groupId)) {
            ApplicationDocument root = draftStore.lockDraft(applicationId, moduleId, null);
            if (StringUtils.isNotBlank(root.getDocContent())) {
                JSONObject rootDefinition = JSONObject.parseObject(root.getDocContent());
                JSONObject rootVersion = OntologyDocumentValues.object(rootDefinition, "version");
                if (rootVersion != null) { rootVersion.put("state", STATE_DRAFT); }
                rootDefinition.remove(OntologyDesignReview.FIELD);
                draftStore.saveLockedDraft(root, rootDefinition, userCode);
            }
        }
        logger.info("本体草稿已保存: applicationId={}, moduleId={}, groupId={}, number={}",
                applicationId, moduleId, groupId, currentNumber + 1);
        return document;
    }

    @Override
    public JSONObject stageDraft(String applicationId, String moduleId, JSONObject expectedRevisions, JSONObject expectedDefinition) {
        var app = access.requireModule(applicationId, moduleId, true);
        ApplicationDocument root = draftStore.lockDraft(applicationId, moduleId, null);
        Map<String, JSONObject> sourceDocuments = draftStore.getDraftDocuments(applicationId, moduleId);
        JSONObject merged = sourceDocuments.isEmpty() ? null : OntologyDraftStore.mergeDocuments(sourceDocuments);
        if (merged == null || StringUtils.isBlank(root.getDocContent())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "未找到本体根草稿");
        }
        access.requireScope(merged, app, moduleId);
        JSONObject revisions = draftStore.getRevisions(applicationId, moduleId);
        if (!OntologyDesignReview.sameRevisions(revisions, expectedRevisions)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "ONT-VER-301 草稿修订已变化，请重新读取");
        }
        if (expectedDefinition == null || !OntologyDesignReview.hash(merged)
                .equals(OntologyDesignReview.hash(expectedDefinition))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.ontology.review.contentChanged"));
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
        JSONObject version = OntologyDocumentValues.object(definition, "version");
        if (version == null) { version = new JSONObject(); definition.put("version", version); }
        version.put("state", state);
        draftStore.saveLockedDraft(root, definition, access.currentUser());
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getGenerationContext(String applicationId, String moduleId) {
        var app = access.requireModule(applicationId, moduleId, true);
        JSONObject revisions = draftStore.getRevisions(applicationId, moduleId);
        Map<String, JSONObject> sourceDocuments = draftStore.getDraftDocuments(applicationId, moduleId);
        JSONObject merged = sourceDocuments.isEmpty() ? null : OntologyDraftStore.mergeDocuments(sourceDocuments);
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
        var app = access.requireModule(applicationId, moduleId, true);
        if (!StringUtils.equals(userCode, access.currentUser())) {
            throw OntologyAccess.denied();
        }
        draftStore.lockDraft(applicationId, moduleId, null);
        Map<String, JSONObject> sourceDocuments = draftStore.getDraftDocuments(applicationId, moduleId);
        JSONObject merged = sourceDocuments.isEmpty() ? null : OntologyDraftStore.mergeDocuments(sourceDocuments);
        if (merged == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "未找到模块 " + moduleId + " 的本体草稿");
        }
        String ontologyId = OntologyDocumentValues.text(merged, "ontologyId");
        if (StringUtils.isBlank(ontologyId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体定义缺少 ontologyId");
        }
        access.requireScope(merged, app, moduleId);
        ontologyId = OntologyIdentity.storageId(app.getTopUnit(), applicationId, moduleId, ontologyId);
        // Publication requires the reviewed content and current group revisions.
        // Check before adding publication metadata, which is not part of the reviewed draft.
        OntologyDesignReview.requireApproved(merged, draftStore.getRevisions(applicationId, moduleId));

        merged.put("x-draft-revisions", draftStore.getRevisions(applicationId, moduleId));
        JSONObject scope = OntologyDocumentValues.object(merged, "scope");
        String topUnit = scope == null ? null : OntologyDocumentValues.text(scope, "topUnit");
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体定义缺少 scope.topUnit");
        }

        int version = ontologyDefineDao.nextVersion(ontologyId);
        JSONObject publishedVersion = OntologyDocumentValues.object(merged, "version");
        if (publishedVersion == null) { publishedVersion = new JSONObject(); merged.put("version", publishedVersion); }
        publishedVersion.put("number", version);
        publishedVersion.put("state", STATE_PUBLISHED);
        String dependencyHash = computeDependencyHash(merged);
        publishedVersion.put("dependencyHash", dependencyHash);
        OntologyDefine define = new OntologyDefine();
        define.setOntologyId(ontologyId);
        define.setVersion(version);
        define.setTopUnit(topUnit);
        define.setApplicationId(applicationId);
        define.setModuleId(moduleId);
        define.setPublishState(OntologyDefine.PUBLISH_STATE_PUBLISHED);
        define.setDefinitionJson(merged.toJSONString());
        define.setDependencyHash(dependencyHash);
        JSONObject defaultDraft = draftStore.getDefaultDraft(applicationId, moduleId);
        if (defaultDraft != null) {
            define.setSourceDraftId(draftStore.getDefaultDraftId(applicationId, moduleId));
        }
        define.setPublishedBy(userCode);
        define.setPublishTime(new Date());
        ontologyDefineDao.saveDefine(define);

        saveDependencies(ontologyId, version, merged);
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
        List<OntologyDefine> definitions = ontologyDefineDao.listLatestPublishedByScope(applicationId, moduleId);
        definitions.forEach(access::requireDefinition);
        return definitions;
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
        JSONObject version = OntologyDocumentValues.object(JSONObject.parseObject(draftContent), "version");
        return version == null ? 0L : version.getLongValue("number");
    }

    private void markDraftPublished(String applicationId, String moduleId, String userCode) {
        ApplicationDocument document = draftStore.lockDraft(applicationId, moduleId, null);
        JSONObject draft = StringUtils.isBlank(document.getDocContent())
                ? null : JSONObject.parseObject(document.getDocContent());
        if (draft == null) {
            return;
        }
        JSONObject version = OntologyDocumentValues.object(draft, "version");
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
        JSONArray objects = OntologyDocumentValues.rows(merged, "objects");
        if (objects != null) {
            for (int i = 0; i < objects.size(); i++) {
                JSONObject object = OntologyDocumentValues.object(objects, i);
                JSONObject key = OntologyDocumentValues.object(object, "key");
                if (key != null) {
                    addSourceSnapshot(snapshots, OntologyDocumentValues.object(key, "source"));
                }
                JSONArray properties = OntologyDocumentValues.rows(object, "properties");
                if (properties != null) {
                    for (int j = 0; j < properties.size(); j++) {
                        addSourceSnapshot(snapshots, OntologyDocumentValues.object(OntologyDocumentValues.object(properties, j), "source"));
                    }
                }
            }
        }
        JSONArray links = OntologyDocumentValues.rows(merged, "links");
        if (links != null) {
            for (int i = 0; i < links.size(); i++) {
                addSourceSnapshot(snapshots, OntologyDocumentValues.object(OntologyDocumentValues.object(links, i), "source"));
            }
        }
        JSONArray actions = OntologyDocumentValues.rows(merged, "actions");
        if (actions != null) {
            for (int i = 0; i < actions.size(); i++) {
                JSONObject implementation = OntologyDocumentValues.object(OntologyDocumentValues.object(actions, i), "implementation");
                if (OntologyDocumentValues.hasImplementationReference(implementation)) {
                    addSourceSnapshot(snapshots, implementation);
                }
            }
        }
        collectRequirementSnapshots(OntologyDocumentValues.object(merged, "provenance"), snapshots);
    }

    private void collectRequirementSnapshots(JSONObject provenance, TreeSet<String> snapshots) {
        if (provenance == null) {
            return;
        }
        for (String category : new String[]{"objects", "properties", "links", "actions", "lifecycles"}) {
            JSONObject elements = OntologyDocumentValues.object(provenance, category);
            if (elements == null) {
                continue;
            }
            for (String elementId : elements.keySet()) {
                JSONObject entry = OntologyDocumentValues.object(elements, elementId);
                JSONObject requirementRef = entry == null
                        ? null : OntologyDocumentValues.object(entry, "requirementRef");
                String requirementId = requirementIdOf(requirementRef);
                if (StringUtils.isNotBlank(requirementId)) {
                    snapshots.add("requirement:" + requirementId + "@"
                            + StringUtils.defaultString(OntologyDocumentValues.text(requirementRef, "hash")));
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
        snapshots.add(OntologyDocumentValues.text(source, "kind") + ":" + id + "@"
                + StringUtils.defaultString(OntologyDocumentValues.text(source, "version"), ""));
        if (StringUtils.isNotBlank(OntologyDocumentValues.text(source, "checkRuleId"))) {
            snapshots.add("check-rule:" + OntologyDocumentValues.text(source, "checkRuleId") + "@");
        }
        if (StringUtils.isNotBlank(OntologyDocumentValues.text(source, "dictionaryCode"))) {
            snapshots.add("dictionary:" + OntologyDocumentValues.text(source, "dictionaryCode") + "@");
        }
    }

    private String sourceIdOf(JSONObject source) {
        if (source == null) {
            return null;
        }
        String field = switch (StringUtils.defaultString(OntologyDocumentValues.text(source, "kind"))) {
            case "table", "column" -> "tableId";
            case "relation" -> "relationId";
            case "dde-api" -> "optApiId";
            case "workflow" -> "flowCode";
            case "page" -> "pageId";
            default -> null;
        };
        return field == null ? null : OntologyDocumentValues.text(source, field);
    }

    private void addDependency(List<OntologyDependency> rows, String ontologyId, int version,
                               String fromType, String fromId, String toType, String toId,
                               String kind, String requiredVersion) {
        if (StringUtils.isAnyBlank(fromType, fromId, toType, toId)) {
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
        row.setVerificationState("declared");
        rows.add(row);
    }

    private void saveDependencies(String ontologyId, int version, JSONObject merged) {
        JSONObject provenance = OntologyDocumentValues.object(merged, "provenance");
        List<OntologyDependency> dependencyRows = new ArrayList<>();
        buildObjectDependencies(ontologyId, version, merged, dependencyRows);
        buildLinkDependencies(ontologyId, version, merged, dependencyRows);
        buildActionDependencies(ontologyId, version, merged, dependencyRows);
        buildLifecycleDependencies(ontologyId, version, merged, dependencyRows);
        buildProjectionDependencies(ontologyId, version, merged, dependencyRows);
        buildRequirementDependencies(ontologyId, version, provenance, dependencyRows);

        // 依赖索引只服务最新版本检索：发布即全量重建，先清掉该本体的全部
        // 历史版本行（同事务，失败回滚则旧行保留）。恢复历史版本走
        // F_ONTOLOGY_DEFINE 快照重新发布再生依赖，不依赖此处的旧行。
        dependencyDao.deleteByOntology(ontologyId);
        dependencyDao.saveIndexBatch(dependencyRows);
    }

    private void buildObjectDependencies(String ontologyId, int version, JSONObject merged,
                                          List<OntologyDependency> dependencyRows) {
        JSONArray objects = OntologyDocumentValues.rows(merged, "objects");
        if (objects == null) {
            return;
        }
        for (int i = 0; i < objects.size(); i++) {
            JSONObject object = OntologyDocumentValues.object(objects, i);
            String objectId = OntologyDocumentValues.text(object, "id");
            JSONObject key = OntologyDocumentValues.object(object, "key");
            JSONObject keySource = key == null ? null : OntologyDocumentValues.object(key, "source");

            if (keySource != null) {
                addDependency(dependencyRows, ontologyId, version, "object", objectId,
                        OntologyDocumentValues.text(keySource, "kind"), sourceIdOf(keySource),
                        "source", OntologyDocumentValues.text(keySource, "version"));
            }
            buildPropertyDependencies(ontologyId, version, object, objectId, dependencyRows);
            JSONArray policyRefs = OntologyDocumentValues.array(object, "policyRefs");
            if (policyRefs != null) {
                for (int j = 0; j < policyRefs.size(); j++) {
                    addDependency(dependencyRows, ontologyId, version, "object", objectId,
                            "policy", OntologyDocumentValues.text(policyRefs, j), "policy", null);
                }
            }
        }
    }

    private void buildPropertyDependencies(String ontologyId, int version, JSONObject object,
                                           String objectId, List<OntologyDependency> dependencyRows) {
        JSONArray properties = OntologyDocumentValues.rows(object, "properties");
        if (properties == null) {
            return;
        }
        for (int i = 0; i < properties.size(); i++) {
            JSONObject property = OntologyDocumentValues.object(properties, i);
            String propertyId = OntologyDocumentValues.text(property, "id");
            if (StringUtils.isAnyBlank(objectId, propertyId)) { continue; }
            String fromId = objectId + "." + propertyId;
            JSONObject source = OntologyDocumentValues.object(property, "source");
            if (source != null && StringUtils.isNoneBlank(OntologyDocumentValues.text(source, "tableId"),
                    OntologyDocumentValues.text(source, "column"))) {
                addDependency(dependencyRows, ontologyId, version, "property", fromId,
                        "column", OntologyDocumentValues.text(source, "tableId") + "." + OntologyDocumentValues.text(source, "column"),
                        "source", OntologyDocumentValues.text(source, "version"));
                if (StringUtils.isNotBlank(OntologyDocumentValues.text(source, "checkRuleId"))) {
                    addDependency(dependencyRows, ontologyId, version, "property", fromId,
                            "check-rule", OntologyDocumentValues.text(source, "checkRuleId"), "reference", null);
                }
            }
            String enumRef = OntologyDocumentValues.text(property, "enumRef");
            if (StringUtils.isNotBlank(enumRef)) {
                addDependency(dependencyRows, ontologyId, version, "property", fromId,
                        "valueType", enumRef, "reference", null);
            }
            JSONObject computed = OntologyDocumentValues.object(property, "computed");
            if (computed != null && StringUtils.isNotBlank(OntologyDocumentValues.text(computed, "functionRef"))) {
                addDependency(dependencyRows, ontologyId, version, "property", fromId,
                        "function", OntologyDocumentValues.text(computed, "functionRef"), "reference", null);
            }
        }
    }

    private void buildLinkDependencies(String ontologyId, int version, JSONObject merged,
                                       List<OntologyDependency> dependencyRows) {
        JSONArray links = OntologyDocumentValues.rows(merged, "links");
        if (links == null) {
            return;
        }
        for (int i = 0; i < links.size(); i++) {
            JSONObject link = OntologyDocumentValues.object(links, i);
            String linkId = OntologyDocumentValues.text(link, "id");
            addDependency(dependencyRows, ontologyId, version, "link", linkId,
                    "object", OntologyDocumentValues.text(link, "from"), "reference", null);
            addDependency(dependencyRows, ontologyId, version, "link", linkId,
                    "object", OntologyDocumentValues.text(link, "to"), "reference", null);
            JSONObject source = OntologyDocumentValues.object(link, "source");
            if (source != null && StringUtils.isNotBlank(OntologyDocumentValues.text(source, "relationId"))) {
                addDependency(dependencyRows, ontologyId, version, "link", linkId,
                        "relation", OntologyDocumentValues.text(source, "relationId"), "source", OntologyDocumentValues.text(source, "version"));
            }
        }
    }

    private void buildActionDependencies(String ontologyId, int version, JSONObject merged,
                                          List<OntologyDependency> dependencyRows) {
        JSONArray actions = OntologyDocumentValues.rows(merged, "actions");
        if (actions == null) {
            return;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = OntologyDocumentValues.object(actions, i);
            String actionId = OntologyDocumentValues.text(action, "id");
            JSONObject implementation = OntologyDocumentValues.object(action, "implementation");
            JSONObject security = OntologyDocumentValues.object(action, "security");

            if (OntologyDocumentValues.hasImplementationReference(implementation)) {
                String kind = OntologyDocumentValues.text(implementation, "kind");
                if ("dde-api".equals(kind)) {
                    addDependency(dependencyRows, ontologyId, version, "action", actionId,
                            "dde-api", OntologyDocumentValues.text(implementation, "optApiId"),
                            "implementation", OntologyDocumentValues.text(implementation, "version"));
                }
                if ("workflow".equals(kind)) {
                    addDependency(dependencyRows, ontologyId, version, "action", actionId,
                            "workflow", OntologyDocumentValues.text(implementation, "flowCode"),
                            "implementation", OntologyDocumentValues.text(implementation, "version"));
                }
                if ("function".equals(kind)) {
                    addDependency(dependencyRows, ontologyId, version, "action", actionId,
                            "function", OntologyDocumentValues.text(implementation, "functionRef"),
                            "implementation", null);
                }
            }
            if (security != null && security.get("policy") instanceof String policyId
                    && StringUtils.isNotBlank(policyId)) {
                addDependency(dependencyRows, ontologyId, version, "action", actionId,
                        "policy", policyId, "policy", null);
            }
            if (StringUtils.isNotBlank(OntologyDocumentValues.text(action, "target"))) {
                addDependency(dependencyRows, ontologyId, version, "action", actionId,
                        "object", OntologyDocumentValues.text(action, "target"), "reference", null);
            }
        }
    }

    private void buildLifecycleDependencies(String ontologyId, int version, JSONObject merged,
                                            List<OntologyDependency> dependencyRows) {
        JSONArray lifecycles = OntologyDocumentValues.rows(merged, "lifecycles");
        if (lifecycles == null) {
            return;
        }
        for (int i = 0; i < lifecycles.size(); i++) {
            JSONObject lifecycle = OntologyDocumentValues.object(lifecycles, i);
            String lifecycleId = OntologyDocumentValues.text(lifecycle, "id");
            addDependency(dependencyRows, ontologyId, version, "lifecycle", lifecycleId,
                    "object", OntologyDocumentValues.text(lifecycle, "object"), "reference", null);
            JSONArray transitions = OntologyDocumentValues.rows(lifecycle, "transitions");
            if (transitions != null) {
                for (int j = 0; j < transitions.size(); j++) {
                    addDependency(dependencyRows, ontologyId, version, "lifecycle", lifecycleId,
                            "action", OntologyDocumentValues.text(OntologyDocumentValues.object(transitions, j), "action"), "reference", null);
                }
            }
        }
    }

    private void buildProjectionDependencies(String ontologyId, int version, JSONObject merged,
                                             List<OntologyDependency> dependencyRows) {
        JSONArray projections = OntologyDocumentValues.rows(merged, "projections");
        if (projections == null) {
            return;
        }
        for (int i = 0; i < projections.size(); i++) {
            JSONObject projection = OntologyDocumentValues.object(projections, i);
            String fromId = StringUtils.defaultIfBlank(OntologyDocumentValues.text(projection, "object"),
                    OntologyDocumentValues.text(projection, "lifecycle"));
            if (StringUtils.isBlank(fromId)) {
                fromId = OntologyDocumentValues.text(projection, "kind");
            }
            if (StringUtils.isNotBlank(OntologyDocumentValues.text(projection, "pageId"))) {
                addDependency(dependencyRows, ontologyId, version, "projection", fromId,
                        "page", OntologyDocumentValues.text(projection, "pageId"), "projection", null);
            }
            if (StringUtils.isNotBlank(OntologyDocumentValues.text(projection, "optApiId"))) {
                addDependency(dependencyRows, ontologyId, version, "projection", fromId,
                        "dde-api", OntologyDocumentValues.text(projection, "optApiId"), "projection", null);
            }
            if (StringUtils.isNotBlank(OntologyDocumentValues.text(projection, "flowCode"))) {
                addDependency(dependencyRows, ontologyId, version, "projection", fromId,
                        "workflow", OntologyDocumentValues.text(projection, "flowCode"), "projection", null);
            }
            JSONArray actions = OntologyDocumentValues.array(projection, "actions");
            if (actions != null) {
                for (int j = 0; j < actions.size(); j++) {
                    addDependency(dependencyRows, ontologyId, version, "projection", fromId,
                            "action", OntologyDocumentValues.text(actions, j), "projection", null);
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
            JSONObject elements = OntologyDocumentValues.object(provenance, category);
            if (elements == null) {
                continue;
            }
            String fromType = category.substring(0, category.length() - 1);
            for (String elementId : elements.keySet()) {
                JSONObject entry = OntologyDocumentValues.object(elements, elementId);
                JSONObject requirementRef = entry == null
                        ? null : OntologyDocumentValues.object(entry, "requirementRef");
                String requirementId = requirementIdOf(requirementRef);
                if (StringUtils.isNotBlank(requirementId)) {
                    addDependency(dependencyRows, ontologyId, version, fromType, elementId,
                            "requirement", requirementId, "requirement",
                            OntologyDocumentValues.text(requirementRef, "hash"));
                }
            }
        }
    }

    private String requirementIdOf(JSONObject requirementRef) {
        if (requirementRef == null || StringUtils.isBlank(OntologyDocumentValues.text(requirementRef, "docId"))) {
            return null;
        }
        String docId = OntologyDocumentValues.text(requirementRef, "docId");
        String sectionId = OntologyDocumentValues.text(requirementRef, "sectionId");
        return StringUtils.isBlank(sectionId) ? docId : docId + ":" + sectionId;
    }
}
