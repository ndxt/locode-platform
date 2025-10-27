package net.locode.platform.resource.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.resource.po.MetaTable;
import org.springframework.stereotype.Repository;

@Repository("metaTableDao")
public class MetaTableDao extends BaseDaoImpl<MetaTable, String> {

}
