package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.CompileProblems;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class CompileProblemsDao extends BaseDaoImpl<CompileProblems, String> {

    public List<CompileProblems> listByRelationId(String applicationId, String relationId, PageDesc pageDesc) {
        return this.listObjectsByProperties(
            Map.of("applicationId", applicationId, "relationId", relationId),
            pageDesc);
    }

    public List<CompileProblems> listByApplicationId(String applicationId, PageDesc pageDesc) {
        return this.listObjectsByProperties(
            Map.of("applicationId", applicationId),
            pageDesc);
    }

    public int deleteByRelationId(String applicationId, String relationId) {
        return this.deleteObjectsByProperties(
            Map.of("applicationId", applicationId, "relationId", relationId));
    }
}
