package net.locode.platform.dde.engine.bizopt.data;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.stream.Stream;

/** Statement-boundary checks only; no connection, application identity or business SQL is used. */
class QuerySqlReadOnlyStatementTest {
    private static Stream<Arguments> singleQueries() {
        return Stream.of(
            Arguments.of("SELECT :sampleYear AS yearValue;", "SELECT :sampleYear AS yearValue"),
            Arguments.of("SELECT 1; -- tail", "SELECT 1"),
            Arguments.of("SELECT 1; /* tail */", "SELECT 1"),
            Arguments.of("SELECT 1; -- tail\r\n /* more ; */", "SELECT 1"),
            Arguments.of("SELECT 1 -- tail ;", "SELECT 1"),
            Arguments.of("SELECT 1 /* tail ; */", "SELECT 1"),
            Arguments.of("SELECT /* keep ; */ 1;", "SELECT /* keep ; */ 1"),
            Arguments.of("SELECT 'a;b' AS label;", "SELECT 'a;b' AS label"),
            Arguments.of("SELECT 'it''s;done' AS label;", "SELECT 'it''s;done' AS label"),
            Arguments.of("SELECT \"semi;column\" FROM sample;", "SELECT \"semi;column\" FROM sample"),
            Arguments.of("SELECT `semi;column` FROM sample;", "SELECT `semi;column` FROM sample"),
            Arguments.of("SELECT ';' AS label", "SELECT ';' AS label"),
            Arguments.of("SELECT '[', 'done]';", "SELECT '[', 'done]'"),
            Arguments.of("SELECT :into AS value;", "SELECT :into AS value"),
            Arguments.of("SELECT [into] FROM sample;", "SELECT [into] FROM sample"),
            Arguments.of("SELECT id FROM sample WHERE 1=1 [ into | AND id=:into ];",
                "SELECT id FROM sample WHERE 1=1 [ into | AND id=:into ]"),
            Arguments.of("WITH sample AS (SELECT 'update;' AS label) SELECT label FROM sample;",
                "WITH sample AS (SELECT 'update;' AS label) SELECT label FROM sample"),
            Arguments.of("(SELECT 1);", "(SELECT 1)")
        );
    }

    @ParameterizedTest
    @MethodSource("singleQueries")
    void removesOnlyTheTerminalCodeSeparatorAndTrailingTrivia(String sql, String expected) {
        Assertions.assertEquals(expected, QuerySqlOperation.validateReadOnlySql(sql));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        ";", "SELECT 1;;", "SELECT 1; SELECT 2", "SELECT 1; DELETE FROM sample",
        "SELECT 1; /* ; */ SELECT 2", "SELECT 1; -- tail\rDELETE FROM sample",
        "SELECT 1 -- mask\r'\n; DELETE FROM sample /* ' */",
        "SELECT 1--2; DELETE FROM sample", "SELECT 1 --\u2003; DELETE FROM sample",
        "SELECT 'unclosed;", "SELECT 1; /* unclosed",
        "SELECT 1 /* outer /* nested ; */ inner */;", "SELECT 1 /*! UNION SELECT 2 */;",
        "SELECT 1 /*M! DELETE FROM sample */;", "SELECT q'[a'b;]' FROM dual;",
        "SELECT $tag$a;b$tag$;", "SELECT 'escaped\\'; SELECT 2; -- tail",
        "SELECT 1 # '\n; DELETE FROM sample # '",
        "SELECT $$'$$ INTO copied_sample;", "SELECT 1 # '\n INTO OUTFILE 'result' # ';",
        "UPDATE sample SET value=1;", "DROP TABLE sample;",
        "WITH changed AS (DELETE FROM sample RETURNING *) SELECT * FROM changed;",
        "WITH changed AS (SELECT 1) UPDATE sample SET value=1;",
        "SELECT value INTO OUTFILE 'result' FROM sample;",
        "SELECT value INTO DUMPFILE 'result' FROM sample;",
        "SELECT * INTO copied_sample FROM sample;",
        "SELECT 1 /* ' */ INTO OUTFILE 'result';",
        "SELECT 1 -- ignored ' quote\r INTO OUTFILE 'result';"
    })
    void stillRejectsMultipleStatementsWritesAndAmbiguousNewSeparatorForms(String sql) {
        ObjectException rejected = Assertions.assertThrows(ObjectException.class,
            () -> QuerySqlOperation.validateReadOnlySql(sql));
        Assertions.assertEquals(ObjectException.PARAMETER_NOT_CORRECT, rejected.getExceptionCode());
    }

    @Test
    void quotedPunctuationCannotDisguiseSelectIntoAsAParameterDescriptor() {
        for (String sql : new String[]{"SELECT '[' INTO OUTFILE 'probe|]';", "SELECT '[' INTO OUTFILE 'probe|]'"}) {
            ObjectException rejected = Assertions.assertThrows(ObjectException.class,
                () -> QuerySqlOperation.validateReadOnlySql(sql));
            Assertions.assertEquals(I18nSupport.getMessage("dde.614.sqlquery_readonly_select_only"),
                rejected.getMessage());
        }
    }

    @Test
    void existingInputsWithoutSeparatorsAreNotRewrittenByTheTerminatorNormalizer() {
        for (String sql : new String[]{"SELECT 1", "SELECT value FROM sample -- tail",
            "SELECT q'[a'b]' FROM dual", "SELECT E'it\\'s'", "SELECT $tag$text$tag$"}) {
            Assertions.assertEquals(sql, QuerySqlOperation.validateReadOnlySql(sql));
        }
    }
}
