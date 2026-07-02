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

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>(super.getFilterField());
        filterField.put("relEntityId", "REL_ENTITY_ID = :relEntityId");
        filterField.put("relMsgId", "REL_MSG_ID = :relMsgId");
        filterField.put("isAccept", "IS_ACCEPT = :isAccept");
        filterField.put("creator", "CREATOR = :creator");
        filterField.put("topUnit", "top_unit = :topUnit");
        return filterField;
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
     * 标记一次性页面为已确认（提交人确认）
     */
    @Transactional
    public int markAccepted(String pageId) {
        String sql = "UPDATE F_ONE_TIME_PAGE SET IS_ACCEPT = 'T' WHERE PAGE_ID = ?";
        return DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{pageId});
    }
}
