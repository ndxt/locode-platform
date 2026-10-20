package net.locode.platform.config;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.PatternLayout;
import ch.qos.logback.classic.joran.JoranConfigurator;
import ch.qos.logback.classic.spi.LoggingEvent;
import ch.qos.logback.core.util.OptionHelper;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DatabaseAccess;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.core.env.PropertiesPropertySource;
import org.springframework.core.env.StandardEnvironment;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.util.Properties;

class SqlParameterLoggingTest {
    private static final String SQL = "update F_DOCUMENT set DOC_CONTENT = ? where DOC_ID = ?";
    private static final String OMITTED = "With data: [SQL parameters omitted]";

    @Test
    void removesLargeSqlParametersFromRootAndCauseMessagesWithoutChangingTheException() throws Exception {
        String body = "private-document-" + "x".repeat(1_000_000) + "\r\nsecond-line";
        SQLException sql = DatabaseAccess.createAccessExceptionWithData(SQL,
                new SQLException("Connection lost", "08S01", 2013), body, "document-id");
        ObjectException error = new ObjectException(sql);

        for (String name : new String[]{"logging.pattern.console", "logging.pattern.file"}) {
            String output = render(name, "Transaction failed", error);
            Assertions.assertTrue(output.contains("java.sql.SQLException: Connection lost"), output);
            Assertions.assertTrue(output.contains("com.centit.support.common.ObjectException:"), output);
            Assertions.assertTrue(output.contains("Caused by:"), output);
            Assertions.assertTrue(output.contains("SQL: " + SQL), output);
            Assertions.assertTrue(output.contains("SqlParameterLoggingTest.java:"), output);
            Assertions.assertTrue(output.contains(OMITTED), output);
            Assertions.assertFalse(output.contains("private-document-"));
            Assertions.assertFalse(output.contains("document-id"));
            Assertions.assertFalse(output.contains("second-line"));
            Assertions.assertTrue(output.length() < 20_000, "SQL parameters must not dominate the log");
        }
        Assertions.assertTrue(sql.getMessage().contains(body.substring(0, 50)));
        Assertions.assertEquals("08S01", sql.getSQLState());
        Assertions.assertEquals(2013, sql.getErrorCode());
        Assertions.assertSame(sql, error.getCause());
    }

    @Test
    void alsoRemovesParametersWhenTheExceptionIsLoggedAsOrdinaryMessageText() throws Exception {
        SQLException sql = DatabaseAccess.createAccessExceptionWithData(SQL,
                new SQLException("Connection lost"), "private-content\nline-two", "document-id");
        for (String name : new String[]{"logging.pattern.console", "logging.pattern.file"}) {
            String output = render(name, "POST /document failed: " + sql.getMessage(), null);
            Assertions.assertTrue(output.contains("POST /document failed: Connection lost"), output);
            Assertions.assertTrue(output.contains("SQL: " + SQL), output);
            Assertions.assertTrue(output.contains(OMITTED), output);
            Assertions.assertFalse(output.contains("private-content"), output);
            Assertions.assertFalse(output.contains("line-two"), output);
        }
    }

    @Test
    void preservesOtherMultilineMessagesAndTheirFollowingStack() throws Exception {
        for (String name : new String[]{"logging.pattern.console", "logging.pattern.file"}) {
            String output = render(name, "first line\nsecond line", new IllegalStateException("ordinary failure"));
            Assertions.assertTrue(output.contains("first line\nsecond line"), output);
            Assertions.assertTrue(output.contains("IllegalStateException: ordinary failure"), output);
            Assertions.assertTrue(output.contains("SqlParameterLoggingTest.java:"), output);
            Assertions.assertFalse(output.contains(OMITTED), output);
        }
    }

    private String render(String name, String message, Throwable error) throws Exception {
        Properties properties = new Properties();
        try (var input = getClass().getResourceAsStream("/application.properties")) {
            Assertions.assertNotNull(input);
            properties.load(input);
        }
        StandardEnvironment environment = new StandardEnvironment();
        environment.getPropertySources().addFirst(new PropertiesPropertySource("application", properties));
        LoggerContext context = new LoggerContext();
        try {
            JoranConfigurator configurator = new JoranConfigurator();
            configurator.setContext(context);
            configurator.doConfigure(new ByteArrayInputStream(("<configuration><include resource=\""
                    + "org/springframework/boot/logging/logback/defaults.xml\"/></configuration>")
                    .getBytes(StandardCharsets.UTF_8)));
            PatternLayout layout = new PatternLayout();
            layout.setContext(context);
            layout.setPattern(OptionHelper.substVars(environment.getProperty(name), context));
            layout.start();
            Logger logger = context.getLogger("net.locode.platform.config.SqlParameterLoggingTest");
            String output = layout.doLayout(new LoggingEvent(Logger.FQCN, logger, Level.ERROR,
                    message, error, null));
            Assertions.assertFalse(output.contains("PARSER_ERROR"), output);
            return output;
        } finally {
            context.stop();
        }
    }
}
