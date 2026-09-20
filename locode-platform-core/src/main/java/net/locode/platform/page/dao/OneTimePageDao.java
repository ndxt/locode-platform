package net.locode.platform.page.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.page.po.OneTimePage;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 一次性页面（生成式页面）DAO
 *
 * relEntityId 语义：发起人 userCode（个人助理=用户本人；群助手=群内发起人，统一为发起人）
 * isAccept 语义：提交人是否已确认（个人助理：发起人确认提交时翻为 true；
 *               群助手其他人填写走 DDE 业务能力，不经本表）
 */
@Repository("oneTimePageDao")
public class OneTimePageDao extends BaseDaoImpl<OneTimePage, String> {

    /** 删除指定生成者的页面，不级联删除会话和业务数据。 */
    @Transactional
    public int deleteByCreator(String pageId, String creator) {
        return DatabaseOptUtils.doExecuteSql(this,
            "DELETE FROM F_ONE_TIME_PAGE WHERE PAGE_ID = ? AND CREATOR = ?",
            new Object[]{pageId, creator});
    }

    /**
     * 按发起人查询其一次性页面列表（我发起的）
     */
    public List<OneTimePage> listByRelEntityId(String relEntityId) {
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("relEntityId", relEntityId);
        return super.listObjectsByProperties(filterMap);
    }

    /**
     * 按 creator 查询其生成的一次性页面列表（我生成的）
     */
    public List<OneTimePage> listByCreator(String creator) {
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("creator", creator);
        return super.listObjectsByProperties(filterMap);
    }

    /**
     * 标记一次性页面为已确认（提交人确认）
     */
    @Transactional
    public void markAccepted(String pageId) {
        String sql = "UPDATE F_ONE_TIME_PAGE SET IS_ACCEPT = 'T' WHERE PAGE_ID = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{pageId});
    }
}
