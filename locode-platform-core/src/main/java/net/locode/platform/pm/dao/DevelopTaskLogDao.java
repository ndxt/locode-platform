package net.locode.platform.pm.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.pm.po.DevelopTaskLog;
import org.springframework.stereotype.Repository;

@Repository("developTaskLogDao")
public class DevelopTaskLogDao extends BaseDaoImpl<DevelopTaskLog, String> {

}
