package net.locode.platform.dde.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.po.OptApiDraft;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

@Repository
public class OptApiDraftDao extends BaseDaoImpl<OptApiDraft, String> {

    public String getApiIdByUrl(String appId, String taskType, String routeUrl) {
        String packetId = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select a.OPT_API_ID " +
                        "from F_OPT_API_DRAFT a  " +
                        "where a.APPLICATION_ID = ? and a.task_type = ? and a.route_url = ?",
                new Object[]{appId, taskType, routeUrl}));
        if(StringUtils.isNotBlank(packetId)) return  packetId;
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select a.OPT_API_ID " +
                        "from F_OPT_API_INFO a   " +
                        "where a.APPLICATION_ID = ? and a.task_type = ? and a.route_url = ?",
                new Object[]{appId, taskType, routeUrl}));
    }
}
