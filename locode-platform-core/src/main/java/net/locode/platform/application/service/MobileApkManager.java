package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.MobileApkInfo;

public interface MobileApkManager {

    /**
     * 根据应用ID获取安装包列表
     */
    JSONArray listMobileApkByTopUnit(String topUnit, String apkType, PageDesc pageDesc);

    /**
     * 新建一个版本
     */
    MobileApkInfo createApkInfo(MobileApkInfo apkInfo);

    /**
     * 删除一个版本
     */
    void deleteApkInfo(String apkId);

    /**
     * 根据ID获取安装包信息
     */
    MobileApkInfo getApkInfoById(String apkId);
}
