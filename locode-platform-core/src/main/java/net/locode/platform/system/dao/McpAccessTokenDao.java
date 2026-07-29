package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.config.OnMcpTokenEnabledCondition;
import net.locode.platform.system.po.McpAccessToken;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Repository;

@Repository("mcpAccessTokenDao")
@Conditional(OnMcpTokenEnabledCondition.class)
public class McpAccessTokenDao extends BaseDaoImpl<McpAccessToken, String> {
}
