package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.framework.common.ArtifactIdentity;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.Objects;
import java.util.Set;

/** App 行锁前仅查询原生键的归属；完整正文与节点解析在锁内进行。 */
@Service("projectWriteTargetResolver")
public class ProjectWriteTargetResolver {
    public static final String GENERATION_HEADER = "X-Project-Generation";
    public static final String GENERATIONS_HEADER = "X-Project-Generations";
    private static final Map<String, String> OWNER_SQL = Map.of(
            "page", "select distinct APPLICATION_ID as application_id from F_PAGE_DRAFT where PAGE_ID=?",
            "api", "select distinct APPLICATION_ID as application_id from F_OPT_API_DRAFT where OPT_API_ID=?",
            "flow", "select distinct APPLICATION_ID as application_id from F_FLOW_DEFINE where FLOW_CODE=?",
            "document", "select distinct APPLICATION_ID as application_id from F_APPLICATION_DOCUMENT where DOC_ID=?",
            "module", "select distinct APPLICATION_ID as application_id from F_MODULE_INFO where MODULE_ID=?",
            "data-scope", "select distinct m.APPLICATION_ID as application_id from F_OPT_DATA_SCOPE s join F_MODULE_INFO m on m.MODULE_ID=s.MODULE_ID where s.OPT_SCOPE_CODE=?");
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private ResourceIdentityManager resourceIdentityManager;

    public static String expectedGeneration(HttpServletRequest request) {
        String value = request.getHeader(GENERATION_HEADER);
        if (value == null) throw invalidGeneration("generation_required", "PROJECT_GENERATION_REQUIRED");
        if (!value.matches("0|[1-9][0-9]*")) throw invalidGeneration("request", "PROJECT_WRITE_REQUEST_INVALID");
        try { Long.parseLong(value); }
        catch (NumberFormatException error) { throw invalidGeneration("request", "PROJECT_WRITE_REQUEST_INVALID"); }
        return value;
    }

    public static Map<String, String> expectedGenerations(HttpServletRequest request) {
        String value = request.getHeader(GENERATIONS_HEADER);
        if (value == null) throw invalidGeneration("generation_required", "PROJECT_GENERATION_REQUIRED");
        Object parsed;
        try { parsed = com.alibaba.fastjson2.JSON.parse(value); }
        catch (RuntimeException error) { throw invalidGeneration("request", "PROJECT_WRITE_REQUEST_INVALID"); }
        if (!(parsed instanceof JSONObject object)) throw invalidGeneration("request", "PROJECT_WRITE_REQUEST_INVALID");
        Map<String, String> result = new java.util.TreeMap<>();
        object.forEach((applicationId, generation) -> {
            if (StringUtils.isBlank(applicationId) || !(generation instanceof String text) || !text.matches("0|[1-9][0-9]*"))
                throw invalidGeneration("request", "PROJECT_WRITE_REQUEST_INVALID");
            try { Long.parseLong(text); }
            catch (NumberFormatException error) { throw invalidGeneration("request", "PROJECT_WRITE_REQUEST_INVALID"); }
            result.put(applicationId, text);
        });
        return result;
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public String resourceApplication(String kind, String id, HttpServletRequest request) {
        String suppliedScope = request.getHeader(ResourceIdentityManager.APPLICATION_HEADER);
        return StringUtils.isNotBlank(suppliedScope) ? suppliedScope : owner(kind, id);
    }

    public void assertResourceScope(String applicationId, String kind, String id, HttpServletRequest request) {
        String nativeId = Set.of("page", "api").contains(kind) && ResourceIdentityManager.hasReferenceHeaders(request)
                ? resourceIdentityManager.resolve(request, kind, id) : id;
        if (!Objects.equals(applicationId, owner(kind, nativeId))) throw invalid();
    }

    /** 模块的 preModuleId 是可选父指针（可空、可等于 applicationId、可悬空），不参与写目标解析。 */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public String creationApplication(String applicationId) {
        if (StringUtils.isBlank(applicationId)) throw invalid();
        return applicationId;
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public String creationApplication(String applicationId, String moduleId) {
        if (StringUtils.isBlank(moduleId)) {
            if (StringUtils.isBlank(applicationId)) throw invalid();
            return applicationId;
        }
        String actualApplication = owner("module", moduleId);
        if (StringUtils.isNotBlank(applicationId) && !Objects.equals(applicationId, actualApplication)) throw invalid();
        return actualApplication;
    }

    public void assertCreationScope(String applicationId, String inputApplicationId, String moduleId) {
        if (!Objects.equals(applicationId, creationApplication(inputApplicationId, moduleId))) throw invalid();
    }

    private String owner(String kind, String id) {
        if ("module".equals(kind)) id = ArtifactIdentity.normalize(id);
        String sql = OWNER_SQL.get(kind);
        if (sql == null || StringUtils.isBlank(id)) throw invalid();
        JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(applicationInfoDao, sql, new Object[]{id});
        if (rows == null || rows.size() != 1 || StringUtils.isBlank(rows.getJSONObject(0).getString("applicationId"))) throw invalid();
        return rows.getJSONObject(0).getString("applicationId");
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_write.target"));
    }

    private static ObjectException invalidGeneration(String key, String code) {
        String message = I18nSupport.getMessage("error.project_write." + key);
        return new ObjectException(JSONObject.of("status", "rejected", "code", code, "retryable", false, "message", message),
                ObjectException.DATA_VALIDATE_ERROR, message);
    }

}
