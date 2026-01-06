package net.locode.platform.page.dao;


import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.page.po.PageDraft;
import org.springframework.stereotype.Repository;

@Repository("pageDraftDao")
public class PageDraftDao extends BaseDaoImpl<PageDraft, String> {

}
