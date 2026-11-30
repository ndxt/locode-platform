package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectExchangeManager;
import net.locode.platform.application.service.ProjectReleaseManager;
import net.locode.platform.application.service.ProjectSnapshotManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveDatabases;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.*;

/** Read-only exchange preparation. It never creates a version, operation, Git commit or tag. */
@Service("projectExchangeManager")
public class ProjectExchangeManagerImpl implements ProjectExchangeManager {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ProjectSnapshotManager snapshots;
    @Autowired private ProjectReleaseManager releases;
    private static final long TTL = 30 * 60 * 1000L;
    private static final Set<String> EXPORT_FIELDS = Set.of("sourceType", "sourceRevision", "versionId", "selection");
    private final Map<String, FrozenPackage> packages = new LinkedHashMap<>();
    private record FrozenPackage(String id, String kind, String owner, String tenant, String appId, String identity,
                                 JSONObject facts, ProjectArchivePackage archive, long expiry, long bytes) { }

    @Override
    public JSONObject exportSources(String appId, String sourceType, String versionId, UserInfo user) throws Exception {
        ApplicationInfo app = authorized(appId, user);
        validateSource(sourceType, versionId);
        ProjectArchivePackage archive = "CURRENT".equals(sourceType)
                ? snapshots.capture(appId, request(ProjectSnapshotRequest.SnapshotType.CURRENT, null), user)
                : releases.getReleasedArchive(appId, versionId, user);
        JSONObject view = preview(archive);
        view.put("sourceType", sourceType);
        if ("CURRENT".equals(sourceType)) view.put("sourceRevision", archive.manifest().getString("captureRevision"));
        else { view.put("versionId", versionId); view.put("sourceCommitId", releases.get(appId, versionId, user).get("commitId")); }
        view.put("targetProjectIdentity", app.getProjectIdentity()); return view;
    }

    @Override
    public JSONObject exportPlan(String appId, JSONObject body, UserInfo user) throws Exception {
        ApplicationInfo app = authorized(appId, user);
        if (body == null || !EXPORT_FIELDS.containsAll(body.keySet()) || !(body.get("sourceType") instanceof String sourceType)
                || !(body.get("selection") instanceof JSONObject selection)) throw invalid("input");
        if (body.containsKey("versionId") && !(body.get("versionId") instanceof String)) throw invalid("input");
        String versionId = body.getString("versionId"); validateSource(sourceType, versionId);
        ProjectArchivePackage archive;
        String commit = null;
        if ("CURRENT".equals(sourceType)) {
            if (!(body.get("sourceRevision") instanceof String revision) || GitConfigValidator.parseRevision(revision) != app.getProjectRevision()) throw invalid("stale_source");
            archive = snapshots.capture(appId, request(ProjectSnapshotRequest.SnapshotType.CURRENT, selection), user);
            if (!revision.equals(archive.manifest().getString("captureRevision"))
                    || !revision.equals(authorized(appId, user).getProjectRevision().toString())) throw invalid("stale_source");
        } else {
            if (body.containsKey("sourceRevision")) throw invalid("input");
            ProjectArchivePackage full = releases.getReleasedArchive(appId, versionId, user);
            archive = snapshots.selectArchive(full, request(ProjectSnapshotRequest.SnapshotType.RELEASE, selection), user.getUserCode());
            commit = releases.get(appId, versionId, user).getString("commitId");
        }
        JSONObject facts = JSONObject.of("sourceType", sourceType, "sourceRevision", archive.manifest().getString("captureRevision"),
                "versionId", versionId, "sourceCommitId", commit, "packageScope", archive.manifest().getString("packageScope"),
                "selection", archive.manifest().get("selection"), "contentDigest", archive.manifest().getString("contentDigest"));
        FrozenPackage frozen = remember("EXPORT", app, user, facts, archive);
        JSONObject view = preview(archive); view.putAll(facts); view.put("planId", frozen.id());
        view.put("fingerprint", ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts)));
        view.put("expiresAt", new Date(frozen.expiry())); view.put("canDownload", true); return view;
    }

    @Override
    public byte[] download(String appId, String planId, UserInfo user) throws Exception {
        FrozenPackage frozen = get(appId, planId, "EXPORT", user);
        return ProjectArchiveIO.writeZip(frozen.archive());
    }

    @Override
    public JSONObject upload(String appId, byte[] bytes, UserInfo user) throws Exception {
        ApplicationInfo app = authorized(appId, user);
        if (bytes == null || bytes.length == 0 || bytes.length > ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes()) throw invalid("upload");
        return registerUpload(app, ProjectArchiveIO.readZip(bytes), user);
    }

    @Override
    public JSONObject registerUpload(String appId, ProjectArchivePackage archive, UserInfo user) {
        return registerUpload(authorized(appId, user), archive, user);
    }

    private JSONObject registerUpload(ApplicationInfo app, ProjectArchivePackage archive, UserInfo user) {
        JSONObject view = preview(archive);
        JSONObject facts = JSONObject.of("contentDigest", archive.manifest().getString("contentDigest"));
        FrozenPackage frozen = remember("UPLOAD", app, user, facts, archive);
        view.put("uploadId", frozen.id()); view.put("expiresAt", new Date(frozen.expiry()));
        view.put("targetProjectIdentity", app.getProjectIdentity()); view.put("canPlan", true); return view;
    }

    /** Internal original upload lookup for the fixed import planner; caller does not accept filesystem paths. */
    @Override public ProjectArchivePackage uploadedArchive(String appId, String id, UserInfo user) { return get(appId, id, "UPLOAD", user).archive(); }

    private FrozenPackage get(String appId, String id, String kind, UserInfo user) {
        ApplicationInfo app = authorized(appId, user); FrozenPackage frozen;
        synchronized (packages) { frozen = packages.get(id); }
        if (frozen == null || frozen.expiry() <= System.currentTimeMillis() || !kind.equals(frozen.kind())
                || !user.getUserCode().equals(frozen.owner()) || !app.getTopUnit().equals(frozen.tenant())
                || !app.getApplicationId().equals(frozen.appId()) || !app.getProjectIdentity().equals(frozen.identity())) throw invalid("expired");
        return frozen;
    }

    private FrozenPackage remember(String kind, ApplicationInfo app, UserInfo user, JSONObject facts, ProjectArchivePackage archive) {
        long size = archive.fileBytes();
        FrozenPackage frozen = new FrozenPackage(UuidOpt.getUuidAsString22(), kind, user.getUserCode(), app.getTopUnit(), app.getApplicationId(),
                app.getProjectIdentity(), facts, archive, System.currentTimeMillis() + TTL, size);
        synchronized (packages) {
            packages.values().removeIf(old -> old.expiry() <= System.currentTimeMillis());
            long used = packages.values().stream().mapToLong(FrozenPackage::bytes).sum();
            while (!packages.isEmpty() && (packages.size() >= 16 || used + size > 512L << 20)) {
                String key = packages.keySet().iterator().next(); used -= packages.remove(key).bytes();
            }
            packages.put(frozen.id(), frozen);
        }
        return frozen;
    }

    static JSONObject preview(ProjectArchivePackage archive) {
        JSONObject manifest = archive.manifest();
        List<ProjectArchiveIO.DecodedDefinition> decoded = ProjectArchiveIO.decodeDefinitions(archive);
        JSONArray nodes = ProjectArchiveIO.workspaceNodes(archive);
        Map<String, JSONObject> serviceMetadata = new LinkedHashMap<>();
        Map<String, String> roleNames = new LinkedHashMap<>();
        for (ProjectArchiveIO.DecodedDefinition definition : decoded) {
            if ("service".equals(definition.objectKey().getString("kind"))) {
                JSONObject body = definition.body();
                serviceMetadata.put(definition.sourceKey().getString("serviceId"),
                        JSONObject.of("serviceName", body.getString("serviceName"), "serviceType", body.getString("serviceType")));
            } else if ("role".equals(definition.objectKey().getString("kind"))
                    && definition.sourceKey().keySet().equals(Set.of("roleCode"))
                    && !definition.body().containsKey("optApiId")
                    && definition.body().get("roleName") instanceof String name && !name.isBlank()) {
                roleNames.put(definition.sourceKey().getString("roleCode"), name);
            }
        }
        // Display safe database identity from the frozen package, never connection properties.
        for (Object value : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) value;
            if ("service".equals(object.getJSONObject("objectKey").getString("kind"))) {
                JSONObject metadata = serviceMetadata.get(object.getJSONObject("sourceKey").getString("serviceId"));
                if (metadata != null) object.putAll(metadata);
            } else if ("role".equals(object.getJSONObject("objectKey").getString("kind"))
                    && object.getJSONObject("sourceKey").keySet().equals(Set.of("roleCode"))) {
                String name = roleNames.get(object.getJSONObject("sourceKey").getString("roleCode"));
                if (name != null) object.put("roleName", name);
            }
        }
        JSONArray databases = ProjectArchiveDatabases.read(archive);
        return JSONObject.of("sourceApplicationId", manifest.getString("sourceApplicationId"), "sourceProjectIdentity", manifest.getString("sourceProjectIdentity"),
                "packageScope", manifest.getString("packageScope"), "snapshotType", manifest.getString("snapshotType"),
                "contentDigest", manifest.getString("contentDigest"), "nodes", nodes,
                "objects", manifest.getJSONArray("objects"), "dependencies", manifest.getJSONArray("dependencies"), "coverage", manifest.getJSONObject("coverage"),
                "databases", databases, "databaseCount", databases.size(),
                "counts", JSONObject.of("objects", manifest.getJSONArray("objects").size(), "files", archive.filePaths().size(), "databases", databases.size()));
    }

    private static ProjectSnapshotRequest request(ProjectSnapshotRequest.SnapshotType type, JSONObject selection) {
        if (selection == null) return new ProjectSnapshotRequest(type, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of());
        if (!Set.of("mode", "nodeIds", "objectKeys").containsAll(selection.keySet()) || !(selection.get("mode") instanceof String mode)
                || !(selection.get("nodeIds") instanceof JSONArray nodes) || !(selection.get("objectKeys") instanceof JSONArray objects)) throw invalid("input");
        if (!Set.of("ALL", "SELECTED").contains(mode) || nodes.stream().anyMatch(value -> !(value instanceof String))
                || objects.stream().anyMatch(value -> !(value instanceof JSONObject))) throw invalid("input");
        return new ProjectSnapshotRequest(type, ProjectSnapshotRequest.SelectionMode.valueOf(mode), nodes.toJavaList(String.class), objects.toJavaList(JSONObject.class));
    }

    private static void validateSource(String type, String id) {
        if (type == null || !Set.of("CURRENT", "RELEASE").contains(type) || "CURRENT".equals(type) && id != null
                || "RELEASE".equals(type) && (id == null || id.isBlank())) throw invalid("input");
    }

    private ApplicationInfo authorized(String id, UserInfo user) {
        ApplicationInfo app = applications.getObjectById(id);
        if (app == null || user == null || user.getUserCode() == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(app.getAppStatus())) throw invalid("authorization");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), app.getApplicationId(), user.getUserCode());
        if (app.getProjectIdentity() == null || !app.getProjectIdentity().matches("[A-Za-z0-9_-]{22}") || app.getProjectRevision() == null || app.getProjectRevision() < 0) throw invalid("authorization");
        return app;
    }
    private static ObjectException invalid(String suffix) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_exchange." + suffix)); }
}
