package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.function.Supplier;

/** 单平台事务内串行内容写入；不启动 worker，也不推断客户端 generation。 */
@Service("projectWriteGateManager")
public class ProjectWriteGateManagerImpl implements ProjectWriteGateManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    private final ThreadLocal<WriteGroup> scopes = new ThreadLocal<>();

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public <T> T execute(String applicationId, String expectedGeneration, UserInfo user,
                         WriteMode mode, Supplier<T> mutation) {
        return executeLocked(applicationId, expectedGeneration, user, mode, mutation, false);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public <T> T executeResourceConfiguration(String applicationId, String expectedGeneration, UserInfo user, Supplier<T> mutation) {
        return executeLocked(applicationId, expectedGeneration, user, WriteMode.CONTENT, mutation, true);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public <T> T executeShared(Map<String, String> expectedGenerations, UserInfo user, Supplier<T> mutation) {
        return executeGroup(expectedGenerations, user, WriteMode.CONTENT, mutation, false);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public <T> T executeSharedResourceConfiguration(Map<String, String> expectedGenerations, UserInfo user, Supplier<T> mutation) {
        return executeGroup(expectedGenerations, user, WriteMode.CONTENT, mutation, true);
    }

    private <T> T executeLocked(String applicationId, String expectedGeneration, UserInfo user,
                                WriteMode mode, Supplier<T> mutation, boolean resourceConfiguration) {
        if (applicationId == null || applicationId.isBlank()) throw error("request", "PROJECT_WRITE_REQUEST_INVALID");
        Map<String, String> expected = new TreeMap<>();
        expected.put(applicationId, expectedGeneration);
        return executeGroup(expected, user, mode, mutation, resourceConfiguration);
    }

    private <T> T executeGroup(Map<String, String> expectedGenerations, UserInfo user, WriteMode mode,
                               Supplier<T> mutation, boolean resourceConfiguration) {
        Object transaction = transaction();
        if (expectedGenerations == null || mode == null || mutation == null || user == null || user.getUserCode() == null
                || user.getUserCode().isBlank()) throw error("request", "PROJECT_WRITE_REQUEST_INVALID");
        Map<String, Long> expected = new TreeMap<>();
        expectedGenerations.forEach((applicationId, value) -> {
            if (applicationId == null || applicationId.isBlank()) throw error("request", "PROJECT_WRITE_REQUEST_INVALID");
            expected.put(applicationId, generation(value));
        });
        if (mode == WriteMode.VERSION && expected.size() != 1) throw error("scope", "PROJECT_WRITE_SCOPE_CONFLICT");
        WriteGroup existing = scopes.get();
        if (existing != null) {
            if (existing.transaction != transaction || !existing.userCode.equals(user.getUserCode()))
                throw error("scope", "PROJECT_WRITE_SCOPE_CONFLICT");
            expected.forEach((applicationId, value) -> {
                WriteScope scope = existing.projects.get(applicationId);
                assertScope(scope, applicationId, transaction);
                if (scope.application.getGeneration().longValue() != value.longValue() || resourceConfiguration && scope.mode == WriteMode.VERSION
                        || mode == WriteMode.VERSION && scope.mode != WriteMode.VERSION)
                    throw error("scope", "PROJECT_WRITE_SCOPE_CONFLICT");
                authorize(scope.application, user, resourceConfiguration);
            });
            return mutation.get();
        }
        WriteGroup group = new WriteGroup(user.getUserCode(), transaction);
        // 全部 App 锁必须在领域读取/写入前持有；排序避免共享对象反向取锁。
        expected.forEach((applicationId, value) -> {
            ApplicationInfo application = applicationInfoDao.getApplicationForUpdate(applicationId);
            authorize(application, user, resourceConfiguration);
            if (application.getGeneration().longValue() != value.longValue()) throw error("generation_changed", "PROJECT_GENERATION_CHANGED");
            group.projects.put(applicationId, new WriteScope(application, user.getUserCode(), mode, transaction));
        });
        scopes.set(group);
        try {
            T result = mutation.get();
            for (WriteScope scope : group.projects.values()) if (scope.changed) {
                ApplicationInfo application = scope.application;
                checkCapacity(scope);
                if (applicationInfoDao.advanceContentCounters(application.getApplicationId(), application.getProjectIdentity(),
                        application.getProjectRevision(), application.getGeneration(), scope.mode == WriteMode.VERSION, user.getUserCode()) != 1)
                    throw error("revision_changed", "PROJECT_REVISION_CHANGED");
            }
            return result;
        } finally {
            scopes.remove();
        }
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void markChanged(String applicationId) {
        WriteScope scope = currentScope(applicationId);
        checkCapacity(scope);
        scope.changed = true;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void requireScope(String applicationId, WriteMode minimumMode) {
        WriteScope scope = currentScope(applicationId);
        if (minimumMode == WriteMode.VERSION && scope.mode != WriteMode.VERSION) throw error("scope", "PROJECT_WRITE_SCOPE_CONFLICT");
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public String scopeGeneration(String applicationId) {
        return Long.toString(currentScope(applicationId).application.getGeneration());
    }

    @Override
    public JSONObject projectState(String applicationId) {
        WriteGroup group = scopes.get();
        WriteScope scope = group == null ? null : group.projects.get(applicationId);
        ApplicationInfo application;
        if (group != null) {
            assertScope(scope, applicationId, transaction());
            application = scope.application;
        } else {
            application = applicationInfoDao.getObjectById(applicationId);
            assertApplication(application);
        }
        long revision = application.getProjectRevision(), generation = application.getGeneration();
        if (scope != null && scope.changed) {
            checkCapacity(scope);
            revision++;
            if (scope.mode == WriteMode.VERSION) generation++;
        }
        return JSONObject.of("projectRevision", Long.toString(revision), "generation", Long.toString(generation));
    }

    private WriteScope currentScope(String applicationId) {
        WriteGroup group = scopes.get();
        WriteScope scope = group == null ? null : group.projects.get(applicationId);
        assertScope(scope, applicationId, transaction());
        return scope;
    }

    private Object transaction() {
        Object resource = TransactionSynchronizationManager.getResource(applicationInfoDao.getDataSource());
        if (!TransactionSynchronizationManager.isActualTransactionActive()
                || TransactionSynchronizationManager.isCurrentTransactionReadOnly() || resource == null)
            throw error("transaction", "PROJECT_WRITE_TRANSACTION_REQUIRED");
        return resource;
    }

    private static void assertScope(WriteScope scope, String applicationId, Object transaction) {
        if (scope == null || !Objects.equals(scope.application.getApplicationId(), applicationId)
                || scope.transaction != transaction) throw error("scope", "PROJECT_WRITE_SCOPE_CONFLICT");
    }

    private static void authorize(ApplicationInfo application, UserInfo user, boolean resourceConfiguration) {
        assertApplication(application);
        if (resourceConfiguration) SecurityMetadata.assertResourceAdmin(application.getTopUnit(), user.getUserCode());
        else SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), application.getApplicationId(), user.getUserCode());
    }

    private static void assertApplication(ApplicationInfo application) {
        if (application == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(application.getAppStatus()))
            throw error("application", "PROJECT_WRITE_APPLICATION_UNAVAILABLE");
        if (application.getApplicationId() == null || application.getTopUnit() == null
                || application.getProjectIdentity() == null || !application.getProjectIdentity().matches("[A-Za-z0-9_-]{22}")
                || application.getProjectRevision() == null || application.getProjectRevision() < 0
                || application.getGeneration() == null || application.getGeneration() < 0)
            throw error("migration", "PROJECT_WRITE_MIGRATION_REQUIRED");
    }

    private static long generation(String value) {
        if (value == null) throw error("generation_required", "PROJECT_GENERATION_REQUIRED");
        if (!value.matches("0|[1-9][0-9]*")) throw error("request", "PROJECT_WRITE_REQUEST_INVALID");
        try { return Long.parseLong(value); }
        catch (NumberFormatException error) { throw error("request", "PROJECT_WRITE_REQUEST_INVALID"); }
    }

    private static void checkCapacity(WriteScope scope) {
        if (scope.application.getProjectRevision() == Long.MAX_VALUE
                || scope.mode == WriteMode.VERSION && scope.application.getGeneration() == Long.MAX_VALUE)
            throw error("capacity", "PROJECT_WRITE_COUNTER_EXHAUSTED");
    }

    private static ObjectException error(String key, String code) {
        String message = I18nSupport.getMessage("error.project_write." + key);
        return new ObjectException(JSONObject.of("status", "rejected", "code", code, "message", message, "retryable", false),
                ObjectException.DATA_VALIDATE_ERROR, message);
    }

    private static final class WriteScope {
        final ApplicationInfo application;
        final String userCode;
        final WriteMode mode;
        final Object transaction;
        boolean changed;
        WriteScope(ApplicationInfo application, String userCode, WriteMode mode, Object transaction) {
            this.application = application; this.userCode = userCode; this.mode = mode; this.transaction = transaction;
        }
    }

    private static final class WriteGroup {
        final Map<String, WriteScope> projects = new TreeMap<>();
        final String userCode;
        final Object transaction;
        WriteGroup(String userCode, Object transaction) { this.userCode = userCode; this.transaction = transaction; }
    }
}
