package net.locode.platform.dde.engine.bizopt.data;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DatabaseAccess;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryAndParams;
import org.springframework.context.MessageSource;

import java.io.StringReader;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Types;
import java.util.*;

/** Explicit SQL-run CLOB types; ordinary values retain DatabaseAccess conversion. */
final class SqlRunParameterBinding {
    private final QueryAndParams query;
    private final boolean[] clobPositions;

    private SqlRunParameterBinding(QueryAndParams query, boolean[] clobPositions) {
        this.query = query;
        this.clobPositions = clobPositions;
    }

    static Set<String> readClobParameters(Map<String, Object> config, MessageSource messages,
                                          Locale locale) {
        if (!config.containsKey("runParamTypes")) {
            return Set.of();
        }
        Object raw = config.get("runParamTypes");
        if (!(raw instanceof Map<?, ?> types)) {
            throw invalid(messages, locale, "dde.701.sql_run_types_config");
        }
        Set<String> names = new LinkedHashSet<>();
        for (Map.Entry<?, ?> entry : types.entrySet()) {
            if (!(entry.getKey() instanceof String name)
                    || !name.matches("[A-Za-z_][A-Za-z0-9_]*")
                    || !"CLOB".equals(entry.getValue())) {
                throw invalid(messages, locale, "dde.701.sql_run_types_config");
            }
            names.add(name);
        }
        return Set.copyOf(names);
    }

    /** Uses the same compiler twice, after scope/dynamic SQL translation, never map order. */
    static SqlRunParameterBinding prepare(QueryAndNamedParams named, Set<String> clobNames,
                                           MessageSource messages, Locale locale) {
        QueryAndParams query = QueryAndParams.createFromQueryAndNamedParams(named);
        boolean[] positions = new boolean[query.getParams().length];
        if (clobNames.isEmpty()) {
            return new SqlRunParameterBinding(query, positions);
        }
        Map<String, Object> marked = new LinkedHashMap<>(named.getParams());
        for (String name : clobNames) {
            Object value = marked.get(name);
            if (!marked.containsKey(name) || (value != null && !(value instanceof String))) {
                throw invalid(messages, locale, "dde.701.sql_run_clob_value", name);
            }
            marked.put(name, new ClobMarker(name));
        }
        QueryAndParams compiled = QueryAndParams.createFromQueryAndNamedParams(named.getQuery(), marked);
        if (!query.getQuery().equals(compiled.getQuery())
                || query.getParams().length != compiled.getParams().length) {
            throw invalid(messages, locale, "dde.701.sql_run_clob_compilation");
        }
        Set<String> used = new HashSet<>();
        for (int index = 0; index < positions.length; index++) {
            Object marker = compiled.getParam(index);
            if (marker instanceof ClobMarker clob) {
                if (!Objects.equals(query.getParam(index), named.getParam(clob.name()))) {
                    throw invalid(messages, locale, "dde.701.sql_run_clob_compilation");
                }
                positions[index] = true;
                used.add(clob.name());
            } else if (!Objects.deepEquals(marker, query.getParam(index))) {
                throw invalid(messages, locale, "dde.701.sql_run_clob_compilation");
            }
        }
        for (String name : clobNames) {
            if (!used.contains(name)) {
                throw invalid(messages, locale, "dde.701.sql_run_clob_unused", name);
            }
        }
        return new SqlRunParameterBinding(query, positions);
    }

    QueryAndParams query() {
        return query;
    }

    /** Readers stay alive through execution and close on bind/execute/budget failure. */
    BoundReaders bind(PreparedStatement statement, DBType databaseType) throws SQLException {
        BoundReaders readers = new BoundReaders();
        boolean hasClob = false;
        for (boolean clob : clobPositions) {
            hasClob |= clob;
        }
        if (!hasClob) {
            DatabaseAccess.setQueryStmtParameters(statement, query.getParams());
            return readers;
        }
        PreparedStatement bindingTarget = (PreparedStatement) Proxy.newProxyInstance(
                PreparedStatement.class.getClassLoader(), new Class<?>[]{PreparedStatement.class},
                (proxy, method, arguments) -> {
                    boolean parameterSetter = arguments != null && arguments.length == 2
                            && arguments[0] instanceof Integer
                            && (method.getName().equals("setObject") || method.getName().equals("setNull"));
                    if (parameterSetter) {
                        int position = (Integer) arguments[0];
                        if (position >= 1 && position <= clobPositions.length && clobPositions[position - 1]) {
                            String value = (String) query.getParam(position - 1);
                            if (value == null || value.isEmpty()) {
                                statement.setNull(position, databaseType == DBType.PostgreSql ? Types.VARCHAR : Types.CLOB);
                            } else {
                                StringReader reader = new StringReader(value);
                                readers.values.add(reader);
                                // PostgreSQL-compatible databases map logical CLOBs to text, not OID large objects.
                                if (databaseType == DBType.PostgreSql) {
                                    statement.setCharacterStream(position, reader, (long) value.length());
                                } else {
                                    statement.setClob(position, reader, (long) value.length());
                                }
                            }
                            return null;
                        }
                    }
                    try {
                        return method.invoke(statement, arguments);
                    } catch (InvocationTargetException error) {
                        throw error.getCause();
                    }
                });
        try {
            DatabaseAccess.setQueryStmtParameters(bindingTarget, query.getParams());
            return readers;
        } catch (SQLException | RuntimeException | Error error) {
            readers.close();
            throw error;
        }
    }

    private static ObjectException invalid(MessageSource messages, Locale locale, String key,
                                           Object... arguments) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                messages.getMessage(key, arguments, locale));
    }

    private record ClobMarker(String name) { }

    static final class BoundReaders implements AutoCloseable {
        private final List<StringReader> values = new ArrayList<>();

        @Override
        public void close() {
            values.forEach(StringReader::close);
        }
    }
}
