package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.application.po.ModuleInfo;
import org.springframework.stereotype.Repository;

@Repository("moduleInfoDao")
public class ModuleInfoDao extends BaseDaoImpl<ModuleInfo, String> {

}
