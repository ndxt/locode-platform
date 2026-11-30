package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.system.po.ThirdAuthState;
import org.springframework.stereotype.Repository;

import java.util.Date;

@Repository
public class ThirdAuthStateDao extends BaseDaoImpl<ThirdAuthState, String> {

    /** 根据 stateId 获取未过期的认证状态；具体状态转换由调用方和条件更新共同保证。 */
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
    public int updateStateWithThirdUser(String stateId, String status, String thirdUserId, String thirdUserInfo) {
        return DatabaseOptUtils.doExecuteSql(this,
            "UPDATE F_THIRD_AUTH_STATE SET AUTH_STATUS = ?, THIRD_USER_ID = ?, " +
            "THIRD_USER_INFO = ?, LAST_UPDATE_TIME = ? WHERE STATE_ID = ? AND AUTH_STATUS = 'P'",
            new Object[]{status, thirdUserId, thirdUserInfo, DatetimeOpt.currentUtilDate(), stateId});
    }

    /**
     * 更新状态
     */
    public int updateStatus(String stateId, String status) {
        return DatabaseOptUtils.doExecuteSql(this,
            "UPDATE F_THIRD_AUTH_STATE SET AUTH_STATUS = ?, LAST_UPDATE_TIME = ? WHERE STATE_ID = ?",
            new Object[]{status, DatetimeOpt.currentUtilDate(), stateId});
    }

    /** 仅在状态仍为 expectedStatus 时完成状态转换，防止并发回调重复消费。 */
    public int updateStatusFrom(String stateId, String expectedStatus, String status) {
        return DatabaseOptUtils.doExecuteSql(this,
            "UPDATE F_THIRD_AUTH_STATE SET AUTH_STATUS = ?, LAST_UPDATE_TIME = ? " +
            "WHERE STATE_ID = ? AND AUTH_STATUS = ?",
            new Object[]{status, DatetimeOpt.currentUtilDate(), stateId, expectedStatus});
    }

    /** 在一次条件更新中消费仍有效的已确认扫码状态。 */
    public int consumeConfirmedQrCode(String stateId) {
        Date now = DatetimeOpt.currentUtilDate();
        return DatabaseOptUtils.doExecuteSql(this,
            "UPDATE F_THIRD_AUTH_STATE SET AUTH_STATUS = 'U', LAST_UPDATE_TIME = ? " +
            "WHERE STATE_ID = ? AND AUTH_TYPE = 'SCAN' AND AUTH_STATUS = 'C' AND EXPIRE_TIME > ?",
            new Object[]{now, stateId, now});
    }

    /**
     * 更新扫码状态和用户信息
     */
    public int updateScanStatus(String stateId, String status, String userCode) {
        return DatabaseOptUtils.doExecuteSql(this,
            "UPDATE F_THIRD_AUTH_STATE SET AUTH_STATUS = ?, USER_CODE = ?, LAST_UPDATE_TIME = ? " +
            "WHERE STATE_ID = ? AND AUTH_STATUS = 'P'",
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
