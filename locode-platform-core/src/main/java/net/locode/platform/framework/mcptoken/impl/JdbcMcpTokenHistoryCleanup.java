package net.locode.platform.framework.mcptoken.impl;

import jakarta.annotation.PostConstruct;
import net.locode.platform.config.OnMcpTokenEnabledCondition;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Conditional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.session.jdbc.config.annotation.SpringSessionDataSource;
import org.springframework.session.jdbc.config.annotation.SpringSessionTransactionManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;

/** Removes expired PAT history even when its owner no longer visits the platform. */
@Component
@Conditional(OnMcpTokenEnabledCondition.class)
@ConditionalOnProperty(prefix = "framework.session-redis", name = "enabled", havingValue = "false")
public class JdbcMcpTokenHistoryCleanup {

    @Autowired
    @SpringSessionDataSource
    private DataSource sessionDataSource;

    @Autowired
    @SpringSessionTransactionManager
    private PlatformTransactionManager sessionTransactionManager;

    private JdbcTemplate jdbcTemplate;
    private TransactionTemplate sessionTransaction;

    @PostConstruct
    public void initialize() {
        jdbcTemplate = new JdbcTemplate(sessionDataSource);
        sessionTransaction = new TransactionTemplate(sessionTransactionManager);
        sessionTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Scheduled(fixedDelay = 300000, initialDelay = 300000)
    public void cleanUpExpiredHistory() {
        sessionTransaction.executeWithoutResult(transaction -> jdbcTemplate.update(
                "DELETE FROM LOCODE_MCP_PAT_TOKEN WHERE CLEANUP_AT <= ?", System.currentTimeMillis()));
    }
}
