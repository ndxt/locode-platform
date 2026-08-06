package net.locode.platform.dde.service;

import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

/**
 * 将项目Service层需要用到的通用服务放在这个，供其他业务服务调用。
 * 使用方法：用下面的注解
 *             (name = "generalService")
 *            protected GeneralService  generalService;
 * @author codefan
 */
public interface DataScopePowerManager {

    /**
     * 获得用户摸个功能方法的数据范围权限，返回null或者size==0表示拥有所有权限
     * @param topUnit 用户租户代码
     * @param sUserCode sUserCode
     * @param apiId 应用接口ID
     * @return 用户摸个功能方法的数据范围权限
     */
    List<String> listUserDataFiltersByApiId(String topUnit, String sUserCode, String apiId);

    /**
     * 创建用户数据范围过滤器，和上面的方法结合使用
     * @param userInfo JSONObject 用户信息
     * @param topUnit 用户租户代码
     * @param applicationId 用户应用
     * @return DataPowerFilter
     */
    DataPowerFilter createUserDataPowerFilter(UserInfo userInfo, String topUnit, String applicationId);

}
