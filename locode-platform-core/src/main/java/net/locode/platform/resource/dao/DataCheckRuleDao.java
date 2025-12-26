package net.locode.platform.resource.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.resource.po.DataCheckRule;
import org.springframework.stereotype.Repository;

@Repository("dataCheckRuleDao")
public class DataCheckRuleDao extends BaseDaoImpl<DataCheckRule, String> {

}
