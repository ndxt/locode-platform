package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.po.PageDefine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 页面投影适配器（ONT-M2-004，2026-09-09 重定位）：
 * 不做语义猜测——页面与对象/动作的映射归 AI Agent 或人工指派。
 * 本适配器只提供两类事实服务：
 * 1. 存量页面清单：模块内已有页面的事实字段（pageId/名称/标签/发布时间），
 *    供逆向建模时 Agent 选择投影绑定，避免重复生成页面；
 * 2. 绑定对账：投影声明的 pageId 是否真实存在，支撑漂移检测与影响分析。
 */
@Service
public class PageOntologyBindingAdapter {

    @Autowired
    private PageDefineDao pageDefineDao;

    /**
     * 模块页面存量清单（事实字段，不含语义推断）；无页面时返回空数组。
     */
    @Transactional(readOnly = true)
    public JSONArray listPageInventory(String moduleId) {
        List<PageDefine> pages = pageDefineDao.listPagesByModuleId(moduleId);
        JSONArray inventory = new JSONArray();
        if (pages == null) {
            return inventory;
        }
        for (PageDefine page : pages) {
            if (page.isDeleted()) {
                continue;
            }
            JSONObject item = new JSONObject();
            item.put("pageId", page.getPageId());
            item.put("pageName", page.getPageName());
            item.put("pageTag", page.getPageTag());
            item.put("publishTime", page.getPublishTime());
            inventory.add(item);
        }
        return inventory;
    }

    /**
     * 绑定对账：pageId 是否真实存在且未删除
     */
    @Transactional(readOnly = true)
    public boolean isProjectionAvailable(String pageId) {
        if (StringUtils.isBlank(pageId)) {
            return false;
        }
        PageDefine page = pageDefineDao.getObjectById(pageId);
        return page != null && !page.isDeleted();
    }
}
