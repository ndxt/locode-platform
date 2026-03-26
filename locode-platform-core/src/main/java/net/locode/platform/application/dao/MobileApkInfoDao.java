package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.MobileApkInfo;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class MobileApkInfoDao extends BaseDaoImpl<MobileApkInfo, String> {

    public List<MobileApkInfo> listByApplicationId(String applicationId, PageDesc pageDesc) {
        return this.listObjectsByProperties(
            Map.of("applicationId", applicationId),
            pageDesc);
    }
}
