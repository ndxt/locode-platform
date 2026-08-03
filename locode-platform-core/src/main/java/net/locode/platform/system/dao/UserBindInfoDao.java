package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.system.po.UserBindInfo;
import org.springframework.stereotype.Repository;

@Repository("userBindInfoDao")
public class UserBindInfoDao extends BaseDaoImpl<UserBindInfo, JSONObject> {

    public UserBindInfo getBindInfoByID(String userCode, String bindId){
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
                "userCode", userCode, "bindId", bindId
        ));
    }

    /**
     * 根据第三方账号ID查询绑定信息
     * @param infoType 平台类型 WX/DD/QQ/FS
     * @param bindId 第三方账号ID
     * @return 绑定信息
     */
    public UserBindInfo getByBindId(String infoType, String bindId) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
            "infoType", infoType,
            "bindId", bindId
        ));
    }

    /**
     * 按用户 + 信息类别精确查询绑定信息（复合主键 userCode + infoType）。
     * 适用于 USBKey(UK) 等一个用户最多一条记录的场景。
     */
    public UserBindInfo getByUserCodeAndInfoType(String userCode, String infoType) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
            "userCode", userCode,
            "infoType", infoType
        ));
    }

    /**
     * 查询用户的所有第三方绑定（不包括设备绑定）
     * @param userCode 用户ID
     * @return 第三方绑定列表
     */
    public java.util.List<UserBindInfo> listThirdBindings(String userCode) {
        return this.listObjectsByFilter(
            "WHERE USER_CODE = :userCode AND INFO_TYPE IN ('WX','DD','QQ','FS')",
            CollectionsOpt.createHashMap("userCode", userCode)
        );
    }

    /**
     * 检查第三方账号是否已被绑定
     * @param infoType 平台类型
     * @param bindId 第三方账号ID
     * @return 是否已绑定
     */
    public boolean isAlreadyBound(String infoType, String bindId) {
        return this.getByBindId(infoType, bindId) != null;
    }
}
