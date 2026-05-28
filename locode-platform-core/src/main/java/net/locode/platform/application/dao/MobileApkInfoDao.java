package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.MobileApkInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

@Repository
public class MobileApkInfoDao extends BaseDaoImpl<MobileApkInfo, String> {

    public JSONArray listMobileApkByTopUnit(String topUnit, String apkType, PageDesc pageDesc) {
        if(StringUtils.equalsAny(apkType, "Android", "iOS", "Harmony", "iPadOS")){
            return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                    "select a.APK_ID, a.APPLICATION_ID, b.APP_NAME, a.APK_TYPE, a.APK_VERSION, a.TOP_UNIT, a.PUBLISH_DATE, " +
                            " a.PUBLISH_DESC, a.APK_FILE_NAME, a.APK_FILE_ID, a.APK_FILE_SIZE, a.CREATOR, a.CREATE_TIME " +
                            " from f_mobile_apk_info a join F_APPLICATION_INFO b on a.APPLICATION_ID=b.APPLICATION_ID " +
                            " where a.TOP_UNIT = ? and a.APK_TYPE = ? order by a.CREATE_TIME desc ",
                    new Object[] {topUnit, apkType},
                    pageDesc);
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
            "select a.APK_ID, a.APPLICATION_ID, b.APP_NAME, a.APK_TYPE, a.APK_VERSION, a.TOP_UNIT, a.PUBLISH_DATE, " +
                " a.PUBLISH_DESC, a.APK_FILE_NAME, a.APK_FILE_ID, a.APK_FILE_SIZE, a.CREATOR, a.CREATE_TIME " +
                " from f_mobile_apk_info a join F_APPLICATION_INFO b on a.APPLICATION_ID=b.APPLICATION_ID " +
                " where a.TOP_UNIT = ? order by a.CREATE_TIME desc ",
            new Object[] {topUnit},
            pageDesc);
    }
}
