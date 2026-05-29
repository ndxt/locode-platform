package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.system.po.ThirdAuthState;
import org.springframework.stereotype.Repository;

@Repository
public class ThirdAuthStateDao extends BaseDaoImpl<ThirdAuthState, String> {

    /**
     * 根据stateId获取有效的认证状态（未过期且状态为待处理）
     */
    public ThirdAuthState getValidState(String stateId) {
        ThirdAuthState state = this.getObjectById(stateId);
        if (state == null) {
            return null;
        }
        // 检查是否过期
        if (state.getExpireTime() != null && state.getExpireTime().before(DatetimeOpt.currentUtilDate())) {
            return null;
        }
        return state;
    }

    /**
     * 根据stateId获取待处理的认证状态
     */
    public ThirdAuthState getPendingState(String stateId) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
            "stateId", stateId,
            "authStatus", "P"
        ));
    }

    /**
     * 更新状态和第三方用户信息
     */
    public void updateStateWithThirdUser(String stateId, String status, String thirdUserId, String thirdUserInfo) {
        DatabaseOptUtils.doExecuteSql(this,
            "UPDATE F_THIRD_AUTH_STATE SET AUTH_STATUS = ?, THIRD_USER_ID = ?, " +
            "THIRD_USER_INFO = ?, UPDATE_TIME = ? WHERE STATE_ID = ?",
            new Object[]{status, thirdUserId, thirdUserInfo, DatetimeOpt.currentUtilDate(), stateId});
    }

    /**
     * 更新状态
     */
    public void updateStatus(String stateId, String status) {
        DatabaseOptUtils.doExecuteSql(this,
            "UPDATE F_THIRD_AUTH_STATE SET AUTH_STATUS = ?, UPDATE_TIME = ? WHERE STATE_ID = ?",
            new Object[]{status, DatetimeOpt.currentUtilDate(), stateId});
    }

    /**
     * 更新扫码状态和用户信息
     */
    public void updateScanStatus(String stateId, String status, String userCode) {
        DatabaseOptUtils.doExecuteSql(this,
            "UPDATE F_THIRD_AUTH_STATE SET AUTH_STATUS = ?, USER_CODE = ?, UPDATE_TIME = ? WHERE STATE_ID = ?",
            new Object[]{status, userCode, DatetimeOpt.currentUtilDate(), stateId});
    }

    /**
     * 清理过期状态
     */
    public int cleanExpiredStates() {
        return DatabaseOptUtils.doExecuteSql(this,
            "DELETE FROM F_THIRD_AUTH_STATE WHERE EXPIRE_TIME < ?",
            new Object[]{DatetimeOpt.currentUtilDate()});
    }
}
