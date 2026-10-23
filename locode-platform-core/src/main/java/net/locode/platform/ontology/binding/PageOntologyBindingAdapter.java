package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.po.PageDefine;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 页面投影适配器（ONT-M2-004，2026-09-09 重定位）：
 * 模块页面存量事实清单，供逆向建模与工件复用选择。
 * 本体规则和按需关联核对由前端共享模块执行。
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

}
