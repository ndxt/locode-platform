package net.locode.platform.template.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.service.ProjectExchangeManager;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMapColumn;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserInfoManager;
import net.locode.platform.template.dao.ApplicationTemplateDao;
import net.locode.platform.template.po.ApplicationTemplate;
import net.locode.platform.template.service.ApplicationTemplateManager;
import net.locode.platform.template.service.TemplateSnapshotManager;
import org.apache.commons.lang3.StringUtils;
import org.eclipse.jgit.lib.Repository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.InputStream;
import java.util.Date;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.TimeUnit;

@Service("applicationTemplateManager")
public class ApplicationTemplateManagerImpl implements ApplicationTemplateManager {
    private static final Logger logger = LoggerFactory.getLogger(ApplicationTemplateManagerImpl.class);
    private static final String APPLIED = "A";
    private static final String APPROVED = ApplicationTemplate.STATUS_APPROVED;
    private static final String REJECTED = "F";
    private static final String DISABLED = "D";
    private static final String OFFICIAL = "T";
    private static final String COMMUNITY = "F";
    private static final long REFRESH_AGE = TimeUnit.DAYS.toMillis(7);
    private static final int MAX_COVER_BYTES = (int) ProjectArchiveIO.DEFAULT_LIMITS.maxFileBytes();
    private static final Set<String> APPLICATION_FIELDS = Set.of("templateName", "pictureFileId", "templateMemo",
            "gitInfoBranch", "gitAccessToken", "templateTags");
    private static final Map<String, String> IMAGE_TYPES = Map.of("png", "image/png", "jpg", "image/jpeg",
            "jpeg", "image/jpeg", "gif", "image/gif", "webp", "image/webp", "avif", "image/avif");
    private static final List<DictionaryMapColumn> USER_NAME_FIELDS = DictionaryMapUtils.getDictionaryMapColumns(ApplicationTemplate.class)
            .stream().filter(field -> CodeRepositoryUtil.USER_CODE_TAG.equals(field.getDictCatalog())).toList();

    @Autowired private ApplicationTemplateDao templates;
    @Autowired private ApplicationInfoDao applications;
    @Autowired private TemplateSnapshotManager snapshots;
    @Autowired private ProjectExchangeManager exchange;
    @Autowired private GitConfigCrypto crypto;
    @Autowired private FileManager files;
    @Autowired private FileFolderManager folders;
    @Autowired private UserInfoManager users;
    @Autowired private PlatformTransactionManager transactions;

    @Override
    public JSONObject access(UserInfo user) {
        return JSONObject.of("authenticated", authenticated(user), "manage", canManage(user),
                "userCode", authenticated(user) ? user.getUserCode() : null);
    }

    @Override
    public JSONArray browse(String tag) {
        JSONArray result = new JSONArray();
        for (ApplicationTemplate template : templates.listTemplates(true)) {
            if (!APPROVED.equals(template.getTemplateStatus())) continue;
            if (StringUtils.isBlank(tag) || tags(template).contains(tag.trim())) result.add(view(template, false));
        }
        return result;
    }

    @Override
    public JSONArray importTargets(String topUnit, UserInfo user) {
        requireUser(user);
        if (StringUtils.isBlank(topUnit)) throw invalid("input");
        String userCode = user.getUserCode();
        SecurityMetadata.assertTenantUser(topUnit, userCode);
        boolean tenantAdmin = SecurityMetadata.isTenantAdmin(topUnit, userCode);
        List<ApplicationInfo> active = applications.listObjectsByProperties(Map.of("topUnit", topUnit,
                "appStatus", ConstValueRepo.DATA_VALID_STATUS_TRUE));
        JSONArray result = new JSONArray();
        active.stream()
                .filter(app -> topUnit.equals(app.getTopUnit()) && app.getProjectIdentity() != null
                        && app.getProjectIdentity().matches("[A-Za-z0-9_-]{22}") && app.getProjectRevision() != null
                        && app.getProjectRevision() >= 0)
                .filter(app -> tenantAdmin || SecurityMetadata.isApplicationDeveloper(topUnit, app.getApplicationId(), userCode))
                .sorted(Comparator.comparing(ApplicationInfo::getAppName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                        .thenComparing(ApplicationInfo::getApplicationId))
                .forEach(app -> result.add(JSONObject.of("applicationId", app.getApplicationId(), "applicationName", app.getAppName())));
        return result;
    }

    @Override
    public JSONArray listManagedTemplates(UserInfo user) {
        requireManage(user);
        List<JSONObject> rows = templates.listTemplates(false).stream().map(template -> {
            JSONObject row = templateView(template, true);
            attachVersionInfo(row, template, null, true);
            return row;
        }).toList();
        mapUserNames(rows);
        return new JSONArray(rows);
    }

    @Override
    public JSONObject detail(String templateId, UserInfo user) {
        ApplicationTemplate template = requireTemplate(templateId, false);
        boolean manage = canManage(user);
        if (!APPROVED.equals(template.getTemplateStatus()) && !manage && !canDevelopSource(template, user))
            throw missing("not_found");
        return view(template, manage || !APPROVED.equals(template.getTemplateStatus()));
    }

    @Override
    public byte[] readInfo(String templateId, String relativePath, UserInfo user) {
        ApplicationTemplate template = requireTemplate(templateId, false);
        if (!APPROVED.equals(template.getTemplateStatus())
                && (!canManage(user) || template.getLastUpdateTime() == null)) throw missing("not_found");
        byte[] result = snapshots.readInfo(templateId, relativePath);
        if (!canManage(user) && !APPROVED.equals(requireTemplate(templateId, false).getTemplateStatus()))
            throw missing("not_found");
        return result;
    }

    @Override
    public Cover readCover(String templateId, UserInfo user) throws IOException {
        ApplicationTemplate template = requireTemplate(templateId, false);
        if (!APPROVED.equals(template.getTemplateStatus()) && !canManage(user) && !canDevelopSource(template, user))
            throw missing("not_found");
        ApplicationInfo source = activeApplication(template.getRelApplicationId(), false);
        if (source == null) throw missing("cover_invalid");
        FileInfo image = cover(template.getPictureFileId(), source.getApplicationId(), source.getTopUnit());
        if (image == null) throw missing("cover_invalid");
        try (InputStream stream = files.loadFileStream(image.getFileMd5())) {
            if (stream == null) throw missing("cover_invalid");
            byte[] bytes = stream.readNBytes(MAX_COVER_BYTES + 1);
            if (bytes.length == 0 || bytes.length > MAX_COVER_BYTES) throw missing("cover_invalid");
            ApplicationTemplate current = requireTemplate(templateId, false);
            if (!Objects.equals(current.getPictureFileId(), template.getPictureFileId())
                    || !APPROVED.equals(current.getTemplateStatus()) && !canManage(user) && !canDevelopSource(current, user))
                throw missing("not_found");
            return new Cover(bytes, IMAGE_TYPES.get(image.getFileType().toLowerCase(Locale.ROOT)));
        }
    }

    @Override
    public JSONObject application(String applicationId, UserInfo user) {
        ApplicationInfo source = requireDeveloper(applicationId, user, false);
        ApplicationTemplate template = templates.findApplicationTemplate(applicationId, false);
        if (template != null && !source.getApplicationId().equals(template.getRelApplicationId())) throw invalid("source_changed");
        JSONObject result = JSONObject.of("applicationName", source.getAppName(),
                "template", template == null ? null : view(template, true));
        try {
            result.put("gitUrl", snapshots.eligibleRepository(source));
            result.put("eligible", true);
            ApplicationVersion latest = snapshots.latestRelease(source);
            if (latest != null) {
                result.put("latestVersionId", latest.getAppVersionId());
                result.put("latestVersionLabel", StringUtils.defaultIfBlank(latest.getVersionLabel(), latest.getTagName()));
                result.put("latestReleaseTime", latest.getReleaseTime());
            }
        } catch (ObjectException unavailable) {
            result.put("gitUrl", null);
            result.put("eligible", false);
            result.put("eligibilityMessage", unavailable.getMessage());
        }
        return result;
    }

    @Override
    public JSONObject apply(String applicationId, JSONObject input, UserInfo user) {
        validateFields(input, APPLICATION_FIELDS);
        String name = readText(input, "templateName", 500);
        String memo = readText(input, "templateMemo", 16000);
        String pictureId = readText(input, "pictureFileId", 64);
        String branch = readText(input, "gitInfoBranch", 255);
        String token = readText(input, "gitAccessToken", 4096);
        Set<String> suggestedTags = input.get("templateTags") != null ? parseTags(input.get("templateTags")) : null;
        if (branch != null && !Repository.isValidRefName("refs/heads/" + branch)) throw invalid("input");
        return transaction().execute(status -> {
            ApplicationInfo source = requireDeveloper(applicationId, user, true);
            ApplicationTemplate template = templates.findApplicationTemplate(applicationId, true);
            boolean created = template == null;
            if (!created) {
                if (!source.getApplicationId().equals(template.getRelApplicationId())) throw invalid("source_changed");
                requireState(template, REJECTED);
            }
            String repository = snapshots.eligibleRepository(source);
            if (pictureId != null) cover(pictureId, source.getApplicationId(), source.getTopUnit());
            if (created) {
                template = new ApplicationTemplate();
                template.setTemplateId(UuidOpt.getUuidAsString22());
                template.setTemplateType(COMMUNITY);
                template.setTemplateTags(suggestedTags == null ? "[]" : JSON.toJSONString(suggestedTags));
                template.setRelApplicationId(source.getApplicationId());
                template.setCreator(user.getUserCode());
                template.setCreateTime(new Date());
            } else if (suggestedTags != null) {
                template.setTemplateTags(JSON.toJSONString(suggestedTags));
            }
            if (input.containsKey("gitAccessToken") || !Objects.equals(repository, template.getGitUrl()))
                template.setGitAccessToken(token == null ? null : crypto.encrypt(token));
            template.setGitUrl(repository);
            template.setGitInfoBranch(branch);
            template.setTemplateName(name == null ? source.getAppName() : name);
            if (StringUtils.isBlank(template.getTemplateName()) || template.getTemplateName().length() > 500)
                throw invalid("input");
            template.setTemplateMemo(memo);
            template.setPictureFileId(pictureId);
            template.setLastUpdator(user.getUserCode());
            template.setTemplateStatus(APPLIED);
            template.setLastUpdateTime(null);
            ApplicationTemplate pending = template;
            persistTemplate(pending, () -> {
                if (created) templates.saveNewObject(pending);
                else templates.updateObjectWithNullField(pending);
            });
            return view(template, true);
        });
    }

    @Override
    public JSONObject review(String templateId, JSONObject input, UserInfo user) {
        requireManage(user);
        validateFields(input, Set.of("approve", "comments", "templateType", "templateTags"));
        if (!(input.get("approve") instanceof Boolean approved)) throw invalid("input");
        String comments = readText(input, "comments", 2000);
        if (!approved && comments == null) throw invalid("review_comments");
        String type = input.get("templateType") != null ? readText(input, "templateType", 1) : null;
        if (type != null && !OFFICIAL.equals(type) && !COMMUNITY.equals(type)) throw invalid("input");
        Set<String> tags = input.get("templateTags") != null ? parseTags(input.get("templateTags")) : null;
        if (approved) {
            ApplicationTemplate current = requireTemplate(templateId, false);
            requireState(current, APPLIED);
            return syncSnapshot(current, user, comments, type, tags);
        }
        return transaction().execute(status -> {
            ApplicationTemplate current = requireTemplate(templateId, true);
            requireState(current, APPLIED);
            markReview(current, REJECTED, user, comments, new Date());
            persistTemplate(current, () -> templates.updateObject(current));
            return view(current, true);
        });
    }

    @Override
    public JSONObject update(String templateId, JSONObject input, UserInfo user) {
        requireManage(user);
        validateFields(input, Set.of("templateType", "templateTags"));
        String type = readText(input, "templateType", 1);
        if (!OFFICIAL.equals(type) && !COMMUNITY.equals(type)) throw invalid("input");
        Set<String> tags = parseTags(input.get("templateTags"));
        return transaction().execute(status -> {
            ApplicationTemplate current = requireTemplate(templateId, true);
            current.setTemplateType(type);
            current.setTemplateTags(JSON.toJSONString(tags));
            persistTemplate(current, () -> templates.updateObject(current));
            return view(current, true);
        });
    }

    private static Set<String> parseTags(Object rawValue) {
        if (!(rawValue instanceof List<?> rawTags) || rawTags.size() > 30) throw invalid("input");
        Set<String> tags = new LinkedHashSet<>();
        for (Object raw : rawTags) {
            if (!(raw instanceof String tag) || StringUtils.isBlank(tag) || tag.length() > 64
                    || GitConfigValidator.containsControl(tag)) throw invalid("input");
            tags.add(tag.trim());
        }
        return tags;
    }

    @Override
    public JSONObject disable(String templateId, UserInfo user) {
        requireManage(user);
        return transaction().execute(status -> {
            ApplicationTemplate current = requireTemplate(templateId, true);
            current.setTemplateStatus(DISABLED);
            persistTemplate(current, () -> templates.updateObject(current));
            return view(current, true);
        });
    }

    @Override
    public JSONObject synchronize(String templateId, UserInfo user) {
        requireManage(user);
        ApplicationTemplate current = requireTemplate(templateId, false);
        if (!APPLIED.equals(current.getTemplateStatus()) && !APPROVED.equals(current.getTemplateStatus()))
            throw invalid("state");
        return syncSnapshot(current, null, null);
    }

    @Override
    public byte[] download(String templateId, UserInfo user) throws IOException {
        requireManage(user);
        ApplicationTemplate current = requireTemplate(templateId, false);
        ProjectArchivePackage archive;
        if (APPROVED.equals(current.getTemplateStatus())) {
            archive = snapshots.readArchive(templateId);
        } else {
            requireState(current, APPLIED);
            archive = current.getLastUpdateTime() == null ? null : snapshots.readArchiveIfPresent(templateId);
            if (archive == null) {
                syncSnapshot(current, null, null);
                archive = snapshots.readArchive(templateId);
            }
        }
        requireArchiveSource(archive, activeApplication(current.getRelApplicationId(), false));
        return ProjectArchiveIO.writeZip(archive);
    }

    private JSONObject syncSnapshot(ApplicationTemplate expected, UserInfo reviewer, String comments) {
        return syncSnapshot(expected, reviewer, comments, null, null);
    }

    private JSONObject syncSnapshot(ApplicationTemplate expected, UserInfo reviewer, String comments,
                                    String templateType, Set<String> templateTags) {
        ApplicationInfo source = activeApplication(expected.getRelApplicationId(), false);
        if (source == null) throw invalid("source_changed");
        String sourceTopUnit = source.getTopUnit();
        String sourceProjectIdentity = source.getProjectIdentity();
        snapshots.synchronize(expected, snapshot -> transaction().executeWithoutResult(status -> {
            ApplicationInfo currentSource = activeApplication(expected.getRelApplicationId(), true);
            if (currentSource == null || !sourceTopUnit.equals(currentSource.getTopUnit())
                    || !sourceProjectIdentity.equals(currentSource.getProjectIdentity())) throw invalid("source_changed");
            ApplicationTemplate current = requireTemplate(expected.getTemplateId(), true);
            if (!expected.equals(current)) throw invalid("changed");
            Date now = snapshot.synchronizedAt();
            if (reviewer != null) markReview(current, APPROVED, reviewer, comments, now);
            if (templateType != null) current.setTemplateType(templateType);
            if (templateTags != null) current.setTemplateTags(JSON.toJSONString(templateTags));
            current.setLastUpdateTime(now);
            persistTemplate(current, () -> templates.updateObjectWithNullField(current));
        }));
        return view(requireTemplate(expected.getTemplateId(), false), true);
    }

    @Override
    public void delete(String templateId, UserInfo user) {
        requireManage(user);
        transaction().executeWithoutResult(status -> {
            requireTemplate(templateId, true);
            templates.deleteObjectById(templateId);
        });
        snapshots.remove(templateId);
    }

    @Override
    public JSONObject prepareImport(String templateId, String applicationId, UserInfo user) {
        ApplicationInfo target = requireDeveloper(applicationId, user, false);
        ApplicationTemplate template = requireTemplate(templateId, false);
        requireState(template, APPROVED);
        if (OFFICIAL.equals(template.getTemplateType()) && refreshDue(template)) {
            syncSnapshot(template, null, null);
            template = requireTemplate(templateId, false);
            requireState(template, APPROVED);
        }
        ProjectArchivePackage archive = snapshots.readArchive(templateId);
        ApplicationTemplate expected = template;
        return transaction().execute(status -> {
            ApplicationInfo source = activeApplication(expected.getRelApplicationId(), true);
            ApplicationTemplate current = requireTemplate(templateId, true);
            if (!expected.equals(current)) throw invalid("changed");
            requireArchiveSource(archive, source);
            return exchange.registerUpload(target.getApplicationId(), archive, user);
        });
    }

    private static void requireArchiveSource(ProjectArchivePackage archive, ApplicationInfo source) {
        if (!TemplateReleaseProof.matchesArchiveSource(source, archive.manifest()))
            throw invalid("source_changed");
    }

    private FileInfo cover(String pictureId, String applicationId, String topUnit) {
        if (StringUtils.isBlank(pictureId)) return null;
        FileInfo image = files.getFileInfoById(pictureId);
        if (image == null || StringUtils.isBlank(applicationId) || StringUtils.isBlank(topUnit)
                || !applicationId.equals(image.getLibraryId()) || !topUnit.equals(image.getTopUnit())
                || StringUtils.isBlank(image.getFolderId()) || StringUtils.isBlank(image.getFileMd5())
                || image.getFileSize() == null || image.getFileSize() <= 0 || image.getFileSize() > MAX_COVER_BYTES
                || StringUtils.isBlank(image.getFileType())
                || !IMAGE_TYPES.containsKey(StringUtils.lowerCase(image.getFileType(), Locale.ROOT)))
            throw missing("cover_invalid");
        FileFolderInfo folder = folders.getFileFolderInfoById(image.getFolderId());
        if (folder == null || !applicationId.equals(folder.getLibraryId()) || !"A".equals(folder.getReadPower()))
            throw missing("cover_invalid");
        String path = folders.getFileFolderPath(folder);
        if (!"static".equals(path) && !StringUtils.startsWith(path, "static/")) throw missing("cover_invalid");
        folders.checkWebAccessFilePower(null, image);
        return image;
    }

    private ApplicationInfo requireDeveloper(String applicationId, UserInfo user, boolean forUpdate) {
        requireUser(user);
        ApplicationInfo app = activeApplication(applicationId, forUpdate);
        if (app == null) throw missing("application_missing");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), app.getApplicationId(), user.getUserCode());
        return app;
    }

    private ApplicationInfo activeApplication(String applicationId, boolean forUpdate) {
        if (StringUtils.isBlank(applicationId)) return null;
        ApplicationInfo app = forUpdate ? applications.getApplicationForUpdate(applicationId)
                : applications.getObjectById(applicationId);
        if (app == null || !applicationId.equals(app.getApplicationId()) || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(app.getAppStatus())
                || StringUtils.isBlank(app.getTopUnit()) || StringUtils.isBlank(app.getProjectIdentity())) return null;
        return app;
    }

    private boolean canDevelopSource(ApplicationTemplate template, UserInfo user) {
        if (!authenticated(user)) return false;
        ApplicationInfo app = activeApplication(template.getRelApplicationId(), false);
        return app != null
                && (SecurityMetadata.isApplicationDeveloper(app.getTopUnit(), app.getApplicationId(), user.getUserCode())
                || SecurityMetadata.isTenantAdmin(app.getTopUnit(), user.getUserCode()));
    }

    private void persistTemplate(ApplicationTemplate template, Runnable write) {
        try {
            write.run();
        } catch (RuntimeException failure) {
            logger.error("Could not persist template {} ({})", template.getTemplateId(), failure.getClass().getSimpleName());
            throw new ObjectException(ResponseData.ERROR_INTERNAL_SERVER_ERROR, I18nSupport.getMessage("error.500.unknown"));
        }
    }

    private static boolean refreshDue(ApplicationTemplate template) {
        return template.getLastUpdateTime() == null
                || System.currentTimeMillis() - template.getLastUpdateTime().getTime() >= REFRESH_AGE;
    }

    private static boolean authenticated(UserInfo user) {
        return user != null && StringUtils.isNotBlank(user.getUserCode());
    }

    private static void requireUser(UserInfo user) {
        if (!authenticated(user)) throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                I18nSupport.getMessage("error.302.user_not_login"));
    }

    private static boolean canManage(UserInfo user) {
        return authenticated(user)
                && SecurityMetadata.isResourceAdmin(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, user.getUserCode());
    }

    private static void requireManage(UserInfo user) {
        requireUser(user);
        SecurityMetadata.assertResourceAdmin(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, user.getUserCode());
    }

    private ApplicationTemplate requireTemplate(String templateId, boolean forUpdate) {
        if (templateId == null || !templateId.matches("[A-Za-z0-9_-]{1,32}")) throw missing("not_found");
        ApplicationTemplate template = forUpdate ? templates.getTemplateForUpdate(templateId) : templates.getObjectById(templateId);
        if (template == null || !templateId.equals(template.getTemplateId())) throw missing("not_found");
        return template;
    }

    private static void requireState(ApplicationTemplate template, String state) {
        if (!state.equals(template.getTemplateStatus())) throw invalid("state");
    }

    private static void markReview(ApplicationTemplate template, String state, UserInfo user, String comments, Date now) {
        template.setTemplateStatus(state);
        template.setReviewer(user.getUserCode());
        template.setReviewTime(now);
        template.setReviewComments(comments);
    }

    private static List<String> tags(ApplicationTemplate template) {
        return StringUtils.isBlank(template.getTemplateTags()) ? List.of()
                : JSON.parseArray(template.getTemplateTags(), String.class);
    }

    private JSONObject view(ApplicationTemplate template, boolean managed) {
        JSONObject response = templateView(template, managed);
        if (managed) mapUserNames(List.of(response));
        attachVersionInfo(response, template, null, managed);
        return response;
    }

    private void attachVersionInfo(JSONObject response, ApplicationTemplate template, ApplicationInfo knownSource,
                                   boolean managed) {
        TemplateSnapshotManager.SnapshotSummary summary = snapshots.readSummaryIfPresent(template.getTemplateId());
        String syncedVersionId = summary != null ? summary.applicationVersionId() : null;
        String syncedVersionLabel = summary != null
                ? StringUtils.defaultIfBlank(summary.versionLabel(), summary.tagName()) : null;
        if (syncedVersionLabel == null && syncedVersionId != null) {
            syncedVersionLabel = snapshots.versionLabel(syncedVersionId);
        }
        if (syncedVersionId != null) response.put("syncedVersionId", syncedVersionId);
        if (syncedVersionLabel != null) response.put("syncedVersionLabel", syncedVersionLabel);
        if (!managed) return;
        ApplicationInfo src = knownSource != null ? knownSource : activeApplication(template.getRelApplicationId(), false);
        ApplicationVersion latest = src == null ? null : snapshots.latestRelease(src);
        if (latest != null) {
            response.put("latestVersionId", latest.getAppVersionId());
            response.put("latestVersionLabel", StringUtils.defaultIfBlank(latest.getVersionLabel(), latest.getTagName()));
            response.put("latestReleaseTime", latest.getReleaseTime());
            boolean hasNewVersion = syncedVersionId != null && !Objects.equals(syncedVersionId, latest.getAppVersionId());
            response.put("hasNewVersion", hasNewVersion);
        }
    }

    private void mapUserNames(List<JSONObject> rows) {
        Set<String> userCodes = new LinkedHashSet<>();
        for (JSONObject row : rows) {
            for (DictionaryMapColumn field : USER_NAME_FIELDS) {
                String userCode = row.getString(field.getFieldName());
                if (StringUtils.isNotBlank(userCode)) userCodes.add(userCode);
            }
        }
        if (userCodes.isEmpty()) return;

        Map<String, String> names = new HashMap<>();
        for (UserInfo user : users.listUsersByCodes(userCodes)) {
            if (StringUtils.isNotBlank(user.getUserName())) names.put(user.getUserCode(), user.getUserName());
        }
        for (JSONObject row : rows) {
            for (DictionaryMapColumn field : USER_NAME_FIELDS) {
                String name = names.get(row.getString(field.getFieldName()));
                if (name != null) row.put(field.getMapFieldName(), name);
            }
        }
    }

    private static JSONObject templateView(ApplicationTemplate template, boolean managed) {
        JSONObject response = JSONObject.of("templateId", template.getTemplateId(), "templateName", template.getTemplateName(),
                "templateType", template.getTemplateType(), "templateStatus", template.getTemplateStatus(),
                "templateTags", tags(template), "pictureFileId", template.getPictureFileId(), "templateMemo", template.getTemplateMemo(),
                "lastUpdateTime", template.getLastUpdateTime());
        if (managed) {
            response.putAll(JSONObject.of("creator", template.getCreator(), "createTime", template.getCreateTime(),
                    "lastUpdator", template.getLastUpdator(),
                    "reviewer", template.getReviewer(), "reviewTime", template.getReviewTime(), "reviewComments", template.getReviewComments(),
                    "relApplicationId", template.getRelApplicationId(),
                    "gitUrl", template.getGitUrl(), "gitInfoBranch", template.getGitInfoBranch(),
                    "hasCredential", StringUtils.isNotBlank(template.getGitAccessToken())));
        }
        return response;
    }

    private static void validateFields(JSONObject input, Set<String> allowed) {
        if (input == null || !allowed.containsAll(input.keySet())) throw invalid("input");
    }

    private static String readText(JSONObject input, String field, int max) {
        Object raw = input.get(field);
        if (raw == null) return null;
        if (!(raw instanceof String value) || value.length() > max) throw invalid("input");
        if (!"templateMemo".equals(field) && !"comments".equals(field) && GitConfigValidator.containsControl(value))
            throw invalid("input");
        return StringUtils.stripToNull(value);
    }

    private TransactionTemplate transaction() {
        return new TransactionTemplate(transactions);
    }

    private static ObjectException invalid(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.template." + message));
    }

    private static ObjectException missing(String message) {
        return new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, I18nSupport.getMessage("error.template." + message));
    }
}
