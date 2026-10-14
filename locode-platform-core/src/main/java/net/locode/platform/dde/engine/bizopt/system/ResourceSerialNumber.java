package net.locode.platform.dde.engine.bizopt.system;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.utils.DdeJdbcTimeouts;
import net.locode.platform.framework.common.I18nSupport;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.sql.Timestamp;
import java.util.Date;

/** A counter enlisted in the caller's DDE resource transaction. Never commits or recycles numbers. */
final class ResourceSerialNumber {
    private ResourceSerialNumber() { }

    static long parseBound(Object value, String name, long defaultValue) {
        if (value == null) return defaultValue;
        try {
            return new BigDecimal(value.toString()).longValueExact();
        } catch (NumberFormatException | ArithmeticException exception) {
            throw invalid(name);
        }
    }

    static long allocate(Connection connection, String table, String owner, String code, Date date,
                         long min, long max, String operation, DataOptContext context) throws SQLException {
        if (table == null || !table.matches("[A-Za-z][A-Za-z0-9_]{0,62}(\\.[A-Za-z][A-Za-z0-9_]{0,62})?")) {
            throw invalid("serialTable");
        }
        if (owner == null || owner.length() > 80 || code == null || code.isBlank() || code.length() > 32) {
            throw invalid("owner/codeCode");
        }
        if (date == null || min < 0 || max <= 0 || min > max) throw invalid("minValue/maxValue/codeBaseDate");
        if (!("new".equals(operation) || "view".equals(operation))) throw invalid("optTye");
        if (connection.getAutoCommit()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.614.serial_transaction_required"));
        }
        boolean preview = "view".equals(operation);
        Long current = readCounter(connection, table, owner, code, date, !preview, context);
        if (preview) return next(current == null ? min : current, min, max);
        if (current == null) {
            // Check exhaustion before initializing so rejected allocations have no table writes.
            next(min, min, max);
            Savepoint initialization = connection.setSavepoint();
            try (PreparedStatement statement = connection.prepareStatement("insert into " + table
                + "(OWNER_CODE,CODE_CODE,CODE_DATE,CUR_NO,CREATE_TIME,LAST_CODE_TIME) values(?,?,?,?,?,?)")) {
                DdeJdbcTimeouts.apply(statement, context);
                bindKey(statement, owner, code, date);
                statement.setLong(4, min);
                Timestamp now = new Timestamp(System.currentTimeMillis());
                statement.setTimestamp(5, now);
                statement.setTimestamp(6, now);
                statement.executeUpdate();
                current = min;
            } catch (SQLException conflict) {
                connection.rollback(initialization);
                if (!isConstraintConflict(conflict)) throw conflict;
                // A competing transaction may have created the same primary key while we waited.
                current = readCounter(connection, table, owner, code, date, true, context);
                if (current == null) throw conflict;
            }
            // Savepoint is cleared by transaction completion. Oracle does not support releaseSavepoint.
        }
        long number = next(current, min, max);
        try (PreparedStatement statement = connection.prepareStatement("update " + table
            + " set CUR_NO=?,LAST_CODE_TIME=? where OWNER_CODE=? and CODE_CODE=? and CODE_DATE=?")) {
            DdeJdbcTimeouts.apply(statement, context);
            statement.setLong(1, number);
            statement.setTimestamp(2, new Timestamp(System.currentTimeMillis()));
            statement.setString(3, owner);
            statement.setString(4, code);
            statement.setDate(5, new java.sql.Date(date.getTime()));
            if (statement.executeUpdate() != 1) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.614.serial_counter_missing"));
            }
        }
        return number;
    }

    private static Long readCounter(Connection connection, String table, String owner, String code,
                                    Date date, boolean lock, DataOptContext context) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement("select CUR_NO from " + table
            + " where OWNER_CODE=? and CODE_CODE=? and CODE_DATE=?" + (lock ? " for update" : ""))) {
            DdeJdbcTimeouts.apply(statement, context);
            bindKey(statement, owner, code, date);
            try (ResultSet result = statement.executeQuery()) {
                if (!result.next()) return null;
                long current = result.getLong(1);
                if (result.wasNull() || current < 0 || result.next()) throw invalid("CUR_NO");
                return current;
            }
        }
    }

    private static void bindKey(PreparedStatement statement, String owner, String code, Date date)
        throws SQLException {
        statement.setString(1, owner);
        statement.setString(2, code);
        statement.setDate(3, new java.sql.Date(date.getTime()));
    }

    private static long next(long current, long min, long max) {
        long floor = Math.max(current, min);
        if (floor >= max) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.614.serial_exhausted", max));
        }
        return floor + 1;
    }

    private static boolean isConstraintConflict(SQLException exception) {
        return exception.getErrorCode() == 1
            || (exception.getSQLState() != null && exception.getSQLState().startsWith("23"));
    }

    private static ObjectException invalid(String parameter) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("dde.614.serial_parameter_invalid", parameter));
    }
}
