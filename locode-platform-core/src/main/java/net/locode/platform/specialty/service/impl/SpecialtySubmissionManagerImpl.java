package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;

import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dao.SpecialtySubmissionDao;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.po.SpecialtySubmission;
import net.locode.platform.specialty.service.SpecialtySubmissionManager;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserInfoManager;
import net.locode.platform.template.service.impl.TemplateReleaseProof;

import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

@Service("specialtySubmissionManager")
public class SpecialtySubmissionManagerImpl implements SpecialtySubmissionManager {
    private static final Set<String> STATES =
            Set.of("reviewing", "ready", "publishing", "published", "no_release");
    private final ApplicationInfoDao applications;
    private final SpecialtySubmissionDao submissions;
    private final SpecialtyCatalogDao catalog;
    private final TemplateReleaseProof releaseProof;
    private final SpecialtyPrivateArchive archive;
    private final SpecialtyRelationalManagerImpl releases;
    private final UserInfoManager users;
    private final SpecialtySubmissionItems items;

    @Value("${locode.specialty.maintenance-read-only:false}")
    private boolean readOnly;

    public SpecialtySubmissionManagerImpl(
            ApplicationInfoDao applications,
            SpecialtySubmissionDao submissions,
            SpecialtyCatalogDao catalog,
            TemplateReleaseProof releaseProof,
            SpecialtyPrivateArchive archive,
            SpecialtyRelationalManagerImpl releases,
            UserInfoManager users) {
        this.applications = applications;
        this.submissions = submissions;
        this.catalog = catalog;
        this.releaseProof = releaseProof;
        this.archive = archive;
        this.releases = releases;
        this.users = users;
        this.items = new SpecialtySubmissionItems(archive, catalog);
    }

    static ObjectException invalid(String key) {
        return SpecialtyContent.error(ObjectException.DATA_VALIDATE_ERROR, "submission." + key);
    }

    private void writable() {
        if (readOnly) throw SpecialtyManagerImpl.conflict("write_frozen");
    }

    private static void reviewer(SpecialtyActor actor) {
        if (actor == null
                || StringUtils.isBlank(actor.id())
                || !"web".equals(actor.channel())
                || !actor.roles().contains("publisher"))
            throw SpecialtyContent.error(ResponseData.ERROR_FORBIDDEN, "forbidden");
    }

    private ApplicationInfo project(String id, UserInfo user, boolean lock) {
        ApplicationInfo app =
                lock ? applications.getApplicationForUpdate(id) : applications.getObjectById(id);
        if (app == null
                || !id.equals(app.getApplicationId())
                || StringUtils.isBlank(app.getTopUnit())
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(app.getAppStatus()))
            throw missing();
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), id, user.getUserCode());
        return app;
    }

    private static ObjectException missing() {
        return SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND, "submission.missing");
    }

    private SpecialtySubmission required(String id, boolean lock) {
        SpecialtySubmission row = submissions.get(id, lock);
        if (row == null) throw missing();
        return row;
    }

    private void verifyArchive() {
        archive.verify(catalog.control("catalog", false).getString("archiveId"));
    }

    private SpecialtySubmission mostRecent(ApplicationInfo app, String status) {
        List<SpecialtySubmission> rows =
                submissions
                        .list(app.getTopUnit(), app.getApplicationId(), status, null, null, 1, 1)
                        .items();
        return rows.isEmpty() ? null : rows.get(0);
    }

    @Override
    public JSONObject application(String appId, int page, int pageSize, UserInfo user) {
        ApplicationInfo app = project(appId, user, false);
        SpecialtyContent.check(page > 0 && pageSize > 0 && pageSize <= 100, "page");
        SpecialtySubmissionDao.Page history =
                submissions.list(app.getTopUnit(), appId, null, null, null, page, pageSize);
        SpecialtySubmission latest =
                page == 1
                        ? (history.items().isEmpty() ? null : history.items().get(0))
                        : mostRecent(app, null);
        SpecialtySubmission passed = mostRecent(app, "published");
        JSONArray list = headers(history.items());
        JSONObject result =
                JSONObject.of(
                        "history",
                        list,
                        "historyTotal",
                        history.total(),
                        "latest",
                        latest == null
                                ? null
                                : page == 1 ? list.get(0) : headers(List.of(latest)).get(0),
                        "lastPublished",
                        passed == null ? null : headers(List.of(passed)).get(0),
                        "submissionId",
                        UuidOpt.getUuidAsString22());
        JSONArray versions = new JSONArray();
        try {
            for (ApplicationVersion v : releaseProof.verifiedReleases(app))
                versions.add(
                        JSONObject.of(
                                "releaseId",
                                v.getAppVersionId(),
                                "commitId",
                                v.getGitCommitId(),
                                "version",
                                v.getVersionLabel()));
        } catch (ObjectException unavailable) {
            result.put("reason", unavailable.getMessage());
        }
        result.put("eligible", !versions.isEmpty());
        result.put("releases", versions);
        if (!versions.isEmpty())
            result.put("releaseId", versions.getJSONObject(0).getString("releaseId"));
        else
            result.putIfAbsent(
                    "reason", I18nSupport.getMessage("error.specialty.submission.release"));
        if (latest != null
                && !"published".equals(latest.getStatusCode())
                && (!"no_release".equals(latest.getStatusCode()) || passed == null))
            result.put("submissionId", latest.getSubmissionId());
        return result;
    }

    @Override
    public JSONObject linked(String appId, UserInfo user) {
        ApplicationInfo app = project(appId, user, false);
        verifyArchive();
        Set<String> ids = new LinkedHashSet<>();
        for (JSONObject decisions : submissions.completedReviews(app.getTopUnit(), appId)) {
            for (String itemId : decisions.keySet()) {
                JSONObject decision = decisions.getJSONObject(itemId);
                if (decision.containsKey("approvedRef")) {
                    JSONObject approved =
                            archive.load(
                                    decision.getJSONObject("approvedRef"),
                                    SpecialtySubmissionItems.APPROVED);
                    ids.add(approved.getJSONObject("entry").getString("entryId"));
                } else if ("reuse".equals(decision.getString("decision"))) {
                    ids.add(StringUtils.substringBeforeLast(decision.getString("targetRef"), "@"));
                }
            }
        }
        JSONArray items = new JSONArray();
        for (String id : ids) {
            JSONObject current;
            try {
                current = releases.execute("read", JSONObject.of("entryId", id), null);
            } catch (ObjectException missing) {
                if (missing.getExceptionCode() == ResponseData.ERROR_NOT_FOUND) continue;
                throw missing;
            }
            JSONObject entry = current.getJSONObject("entry");
            items.add(
                    JSONObject.of(
                            "itemId",
                            id,
                            "artifactRef",
                            current.get("ref"),
                            "anchor",
                            entry.get("title"),
                            "excerpt",
                            entry.get("summary"),
                            "permission",
                            I18nSupport.getMessage("label.specialty.submission.publicSource"),
                            "proposal",
                            "reuse",
                            "rationale",
                            I18nSupport.getMessage("label.specialty.submission.linked"),
                            "targetRef",
                            current.get("ref"),
                            "baseHash",
                            current.get("contentHash"),
                            "entry",
                            entry,
                            "sources",
                            current.get("sources"),
                            "tagDefinitions",
                            current.get("tagDefinitions")));
        }
        return JSONObject.of("items", items);
    }

    @Override
    public JSONObject submit(String appId, JSONObject input, UserInfo user) {
        writable();
        SpecialtyContent.fields(
                input,
                "submissionId expectedRevision releaseId items",
                "baseSubmissionId notes permission");
        String id = SpecialtyContent.text(input.get("submissionId"), "submissionId");
        SpecialtyContent.check(id.matches("[A-Za-z0-9_-]{22}"), "submissionId");
        long expected = revision(input);
        String releaseId = SpecialtyContent.text(input.get("releaseId"), "releaseId");
        String actor = user.getUserCode();
        String hash = SpecialtyContent.hash(JSONArray.of(actor, appId, input));
        ApplicationInfo app = project(appId, user, false);
        SpecialtySubmission existing = submissions.get(id, false);
        if (existing != null) {
            owns(existing, app);
            verifyArchive();
            if (hash.equals(manifest(existing).getString("requestHash"))) return detail(existing);
        }
        verifyArchive();
        JSONObject refs = items.freeze(SpecialtyContent.array(input.get("items"), "items", true));
        SpecialtySubmission saved =
                catalog.transaction(
                        () ->
                                saveSubmission(
                                        app,
                                        user,
                                        id,
                                        expected,
                                        input.getString("baseSubmissionId"),
                                        hash,
                                        input,
                                        releaseId,
                                        refs));
        return detail(saved);
    }

    private SpecialtySubmission saveSubmission(
            ApplicationInfo app,
            UserInfo user,
            String id,
            long expected,
            String base,
            String requestHash,
            JSONObject input,
            String releaseId,
            JSONObject refs) {
        ApplicationInfo locked = project(app.getApplicationId(), user, true);
        if (!Objects.equals(app.getProjectIdentity(), locked.getProjectIdentity()))
            throw invalid("release");
        ApplicationVersion release =
                releaseProof.verifiedReleases(locked).stream()
                        .filter(v -> releaseId.equals(v.getAppVersionId()))
                        .findFirst()
                        .orElseThrow(() -> invalid("release"));

        SpecialtySubmission row = submissions.get(id, expected != 0);
        JSONObject old = null;
        if (row != null) {
            owns(row, locked);
            old = manifest(row);
            if (requestHash.equals(old.get("requestHash"))) return row;
            requireRevision(row, expected);
        }
        SpecialtySubmission latest = mostRecent(locked, null);
        if (old == null) {
            SpecialtySubmission passed = mostRecent(locked, "published");
            boolean hasOpenRound =
                    latest != null
                            && !Set.of("published", "no_release").contains(latest.getStatusCode());
            if (expected != 0
                    || hasOpenRound
                    || latest != null && passed == null
                    || !Objects.equals(base, passed == null ? null : passed.getSubmissionId())) {
                throw SpecialtyManagerImpl.conflict("submission.round");
            }
            row = new SpecialtySubmission();
            row.setSubmissionId(id);
            row.setApplicationId(locked.getApplicationId());
            row.setTopUnit(locked.getTopUnit());
            row.setCreator(user.getUserCode());
            row.setCreateTime(new Date(catalog.databaseTime()));
            row.setReviewJson(JSONObject.of("decisions", new JSONObject()));
        } else {
            boolean maySupplement =
                    !"no_release".equals(row.getStatusCode()) || hasRejections(row.decisions());
            if (latest == null
                    || !id.equals(latest.getSubmissionId())
                    || !maySupplement
                    || Set.of("published", "publishing").contains(row.getStatusCode())
                    || !releaseId.equals(old.get("releaseId"))
                    || !Objects.equals(base, old.get("baseSubmissionId"))) {
                throw SpecialtyManagerImpl.conflict("submission.round");
            }
            boolean samePermission =
                    Objects.equals(input.get("permission"), old.get("permission"))
                            && Objects.equals(input.get("notes"), old.get("notes"));
            row.getReviewJson()
                    .put(
                            "decisions",
                            samePermission
                                    ? SpecialtySubmissionItems.retained(
                                            old.getJSONObject("items"), refs, row.decisions())
                                    : new JSONObject());
        }

        JSONObject frozen =
                JSONObject.of(
                        "releaseId",
                        releaseId,
                        "commitId",
                        release.getGitCommitId(),
                        "releaseDigest",
                        release.getContentDigest(),
                        "projectIdentity",
                        locked.getProjectIdentity(),
                        "baseSubmissionId",
                        base,
                        "requestHash",
                        requestHash,
                        "items",
                        refs);
        for (String field : List.of("notes", "permission")) {
            if (input.containsKey(field))
                frozen.put(field, SpecialtyContent.text(input.get(field), field));
        }
        row.setManifestRef(archive.store(SpecialtySubmissionItems.MANIFEST, frozen));
        row.setStatusCode(SpecialtySubmissionItems.status(refs, row.decisions()));
        row.setLastUpdator(user.getUserCode());
        if (old == null) {
            row.setRevisionNo(1L);
            row.setLastUpdateTime(row.getCreateTime());
            submissions.insert(row);
        } else {
            save(row);
        }
        return row;
    }

    private static boolean hasRejections(JSONObject decisions) {
        for (String key : decisions.keySet()) {
            if ("reject".equals(decisions.getJSONObject(key).get("decision"))) return true;
        }
        return false;
    }

    private static long revision(JSONObject input) {
        Object rev = input.get("expectedRevision");
        SpecialtyContent.check(
                (rev instanceof Integer || rev instanceof Long) && ((Number) rev).longValue() >= 0,
                "expectedRevision");
        return ((Number) rev).longValue();
    }

    private static void requireRevision(SpecialtySubmission row, long rev) {
        if (row.getRevisionNo() != rev) throw SpecialtyManagerImpl.conflict("revision");
    }

    private void save(SpecialtySubmission row) {
        long rev = row.getRevisionNo();
        row.setRevisionNo(Math.addExact(rev, 1));
        row.setLastUpdateTime(new Date(catalog.databaseTime()));
        if (!submissions.update(row, rev)) throw SpecialtyManagerImpl.conflict("revision");
    }

    private static void owns(SpecialtySubmission row, ApplicationInfo app) {
        if (!app.getApplicationId().equals(row.getApplicationId())
                || !app.getTopUnit().equals(row.getTopUnit())) throw missing();
    }

    private JSONObject manifest(SpecialtySubmission row) {
        return archive.load(row.getManifestRef(), SpecialtySubmissionItems.MANIFEST);
    }

    private JSONArray headers(List<SpecialtySubmission> rows) {
        JSONArray result = new JSONArray();
        Set<String> codes = new LinkedHashSet<>();
        for (SpecialtySubmission row : rows) {
            JSONObject values =
                    JSONObject.of(
                            "submissionId",
                            row.getSubmissionId(),
                            "topUnit",
                            row.getTopUnit(),
                            "applicationId",
                            row.getApplicationId(),
                            "creator",
                            row.getCreator(),
                            "createTime",
                            row.getCreateTime(),
                            "lastUpdator",
                            row.getLastUpdator(),
                            "lastUpdateTime",
                            row.getLastUpdateTime(),
                            "reviewer",
                            row.getReviewer(),
                            "reviewTime",
                            row.getReviewTime(),
                            "reviewComments",
                            row.getReviewComments(),
                            "statusCode",
                            row.getStatusCode(),
                            "revisionNo",
                            row.getRevisionNo());
            for (String key : List.of("creator", "lastUpdator", "reviewer"))
                if (values.get(key) != null) codes.add(values.getString(key));
            result.add(values);
        }
        if (!codes.isEmpty()) {
            Map<String, String> names = new HashMap<>();
            for (UserInfo u : users.listUsersByCodes(codes))
                names.put(u.getUserCode(), u.getUserName());
            for (JSONObject values : result.toList(JSONObject.class))
                for (String key : List.of("creator", "lastUpdator", "reviewer"))
                    if (names.containsKey(values.getString(key)))
                        values.put(key + "Name", names.get(values.getString(key)));
        }
        return result;
    }

    private JSONObject detail(SpecialtySubmission row) {
        verifyArchive();
        JSONObject result = headers(List.of(row)).getJSONObject(0);
        JSONObject manifest = manifest(row);
        result.put("releaseId", manifest.get("releaseId"));
        result.put("notes", manifest.get("notes"));
        result.put("permission", manifest.get("permission"));
        result.put("baseSubmissionId", manifest.get("baseSubmissionId"));
        JSONArray entries = new JSONArray();
        JSONObject decisions = new JSONObject();
        JSONObject refs = manifest.getJSONObject("items");
        for (String id : refs.keySet()) {
            JSONObject entry = archive.load(refs.getJSONObject(id), SpecialtySubmissionItems.ITEM);
            if (entry.remove("artifactHash") != null) {
                // Release-verified submissions could quote the evidence directly in their anchor.
                entry.putIfAbsent("excerpt", entry.get("anchor"));
            }
            entries.add(entry);
            JSONObject saved = row.decisions().getJSONObject(id);
            if (saved != null) {
                JSONObject view = saved.clone();
                if (view.containsKey("approvedRef")) {
                    JSONObject approved =
                            archive.load(
                                    view.getJSONObject("approvedRef"),
                                    SpecialtySubmissionItems.APPROVED);
                    view.remove("approvedRef");
                    if ("published".equals(row.getStatusCode())) {
                        view.put(
                                "publishedRef",
                                SpecialtyContent.ref(approved.getJSONObject("entry")));
                    }
                    for (String key : List.of("entry", "sources", "tagDefinitions"))
                        view.put(key, approved.get(key));
                }
                decisions.put(id, view);
            }
        }
        String operationId = row.getReviewJson().getString("operationId");
        if (operationId != null) result.put("operationId", operationId);
        result.put("items", entries);
        result.put("decisions", decisions);
        return result;
    }

    @Override
    public JSONObject projectDetail(String appId, String id, UserInfo user) {
        ApplicationInfo app = project(appId, user, false);
        SpecialtySubmission row = required(id, false);
        owns(row, app);
        return detail(reconcile(row));
    }

    @Override
    public JSONObject queue(
            String status, String from, String to, int page, int size, SpecialtyActor actor) {
        reviewer(actor);
        SpecialtyContent.check(status == null || STATES.contains(status), "status");
        SpecialtyContent.check(page > 0 && size > 0 && size <= 100, "page");
        Timestamp start =
                from == null
                        ? null
                        : Timestamp.valueOf(SpecialtyContent.date(from, "from").atStartOfDay());
        Timestamp until =
                to == null
                        ? null
                        : Timestamp.valueOf(
                                SpecialtyContent.date(to, "to").plusDays(1).atStartOfDay());
        SpecialtyContent.check(start == null || until == null || start.before(until), "to");
        SpecialtySubmissionDao.Page found =
                submissions.list(null, null, status, start, until, page, size);
        return JSONObject.of("items", headers(found.items()), "total", found.total());
    }

    @Override
    public JSONObject reviewDetail(String id, SpecialtyActor actor) {
        reviewer(actor);
        return detail(reconcile(required(id, false)));
    }

    @Override
    public JSONObject review(String id, JSONObject input, SpecialtyActor actor) {
        reviewer(actor);
        writable();
        SpecialtyContent.fields(input, "expectedRevision decisions", "reviewComments");
        long expected = revision(input);
        JSONObject patch = SpecialtyContent.object(input.get("decisions"), "decisions");
        SpecialtySubmission saved =
                catalog.transaction(() -> saveReview(id, input, actor, expected, patch));
        return detail(saved);
    }

    private SpecialtySubmission saveReview(
            String id, JSONObject input, SpecialtyActor actor, long expected, JSONObject patch) {
        SpecialtySubmission row = required(id, true);
        verifyArchive();
        String comments =
                input.containsKey("reviewComments")
                        ? input.getString("reviewComments")
                        : row.getReviewComments();
        SpecialtyContent.check(comments == null || comments.length() <= 2000, "reviewComments");
        JSONObject manifest = manifest(row);
        JSONObject refs = manifest.getJSONObject("items");
        JSONObject decisions = SpecialtyContent.copy(row.decisions());
        for (String key : patch.keySet()) {
            if (!refs.containsKey(key)) throw invalid("item");
            JSONObject item = archive.load(refs.getJSONObject(key), SpecialtySubmissionItems.ITEM);
            JSONObject decision =
                    items.decision(
                            SpecialtyContent.object(patch.get(key), "decision"),
                            item,
                            comments,
                            row.getApplicationId() + "/" + manifest.getString("releaseId"));
            if (decision == null) decisions.remove(key);
            else decisions.put(key, decision);
        }
        boolean unchanged =
                decisions.equals(row.decisions())
                        && Objects.equals(comments, row.getReviewComments());
        if (unchanged
                && actor.id().equals(row.getReviewer())
                && (row.getRevisionNo() == expected || row.getRevisionNo() == expected + 1))
            return row;
        requireRevision(row, expected);
        if (!Set.of("reviewing", "ready").contains(row.getStatusCode()))
            throw SpecialtyManagerImpl.conflict("immutable");
        if (hasRejections(decisions))
            SpecialtyContent.check(StringUtils.isNotBlank(comments), "reviewComments");
        row.getReviewJson().put("decisions", decisions);
        row.setStatusCode(SpecialtySubmissionItems.status(refs, decisions));
        row.setReviewer(actor.id());
        row.setReviewComments(comments);
        row.setReviewTime(new Date(catalog.databaseTime()));
        save(row);
        return row;
    }

    /** Reading the application only records a receipt already confirmed by the catalog. */
    private SpecialtySubmission reconcile(SpecialtySubmission row) {
        if (!"publishing".equals(row.getStatusCode())) return row;
        String operationId = row.getReviewJson().getString("operationId");
        var operation = catalog.operation(operationId);
        if (operation == null) throw SpecialtyCatalogDao.inconsistent();
        return "succeeded".equals(operation.getStateCode())
                ? confirmSubmission(row.getSubmissionId())
                : row;
    }

    private SpecialtySubmission confirmSubmission(String id) {
        return catalog.transaction(
                () -> {
                    SpecialtySubmission row = required(id, true);
                    if ("publishing".equals(row.getStatusCode())) {
                        row.setStatusCode("published");
                        save(row);
                    }
                    return row;
                });
    }

    private SpecialtySubmission reserveSubmission(String id, long expected, SpecialtyActor actor) {
        SpecialtySubmission row = required(id, true);
        if (Set.of("published", "publishing").contains(row.getStatusCode())) return row;
        requireRevision(row, expected);
        if (!"ready".equals(row.getStatusCode()))
            throw SpecialtyManagerImpl.conflict("submission.round");
        List<JSONObject> accepted = new ArrayList<>();
        for (String itemId : row.decisions().keySet()) {
            JSONObject ref = row.decisions().getJSONObject(itemId).getJSONObject("approvedRef");
            if (ref != null) accepted.add(archive.load(ref, SpecialtySubmissionItems.APPROVED));
        }
        // The release reservation locks the catalog and verifies its archive in this transaction.
        String operationId = releases.reserveSubmissionBatch(accepted, actor);
        row.getReviewJson().put("operationId", operationId);
        row.setStatusCode("publishing");
        save(row);
        return row;
    }

    @Override
    public JSONObject publish(String id, JSONObject input, SpecialtyActor actor) {
        reviewer(actor);
        writable();
        SpecialtyContent.fields(input, "expectedRevision", "");
        long expected = revision(input);
        SpecialtySubmission row = catalog.transaction(() -> reserveSubmission(id, expected, actor));
        if ("published".equals(row.getStatusCode())) return detail(row);
        releases.finishSubmissionBatch(row.getReviewJson().getString("operationId"));
        return detail(confirmSubmission(id));
    }
}
