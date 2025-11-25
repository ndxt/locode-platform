package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.application.po.ApplicationVersion;
import org.springframework.stereotype.Repository;

@Repository
public class ApplicationVersionDao extends BaseDaoImpl<ApplicationVersion, String> {
}
