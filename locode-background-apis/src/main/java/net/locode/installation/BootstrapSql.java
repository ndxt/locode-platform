package net.locode.installation;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

/** Runs only the reviewed classpath manifest; supports MySQL CLI DELIMITER without multi-query JDBC. */
final class BootstrapSql {
    private BootstrapSql() { }

    static JSONObject manifest() throws IOException {
        return manifest("mysql8-first-install.json");
    }

    static JSONObject manifest(String name) throws IOException {
        JSONObject manifest = JSON.parseObject(read("db/bootstrap/" + name));
        if (manifest.getIntValue("formatVersion") != 1 || manifest.getJSONArray("scripts").isEmpty()) {
            throw new IllegalStateException("Unsupported bootstrap manifest");
        }
        return manifest;
    }

    static String read(String resource) throws IOException {
        if (!resource.startsWith("db/bootstrap/") || resource.contains("..")) {
            throw new IllegalArgumentException("Invalid bootstrap resource");
        }
        try (var input = new ClassPathResource(resource).getInputStream()) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    static void execute(Connection connection, String resource) throws IOException, SQLException {
        for (String sql : statements(read(resource))) {
            try (Statement statement = connection.createStatement()) {
                statement.execute(sql);
                // Consume SELECT audit results without logging account or configuration contents.
                while (statement.getMoreResults() || statement.getUpdateCount() != -1) { }
            }
        }
    }

    static List<String> statements(String input) {
        StringBuilder normalized = new StringBuilder();
        // Existing migration files only use full-line '--' comments, never executable /*!...*/ blocks.
        for (String line : input.replace("\r", "").split("\n")) {
            if (!line.stripLeading().startsWith("--")) normalized.append(line).append('\n');
        }
        String source = normalized.toString();
        List<String> result = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        String delimiter = ";";
        char quote = 0;
        for (int i = 0; i < source.length();) {
            if (quote == 0 && (i == 0 || source.charAt(i - 1) == '\n')
                    && source.regionMatches(true, i, "DELIMITER ", 0, 10)) {
                int end = source.indexOf('\n', i);
                if (!current.toString().isBlank()) throw new IllegalArgumentException("DELIMITER inside unfinished SQL");
                delimiter = source.substring(i + 10, end < 0 ? source.length() : end).trim();
                if (!delimiter.equals(";") && !delimiter.equals("$$")) throw new IllegalArgumentException("Unsupported SQL delimiter");
                i = end < 0 ? source.length() : end + 1;
                continue;
            }
            char character = source.charAt(i);
            if (quote != 0) {
                current.append(character);
                i++;
                if (character == '\\' && i < source.length()) current.append(source.charAt(i++));
                else if (character == quote) {
                    if (i < source.length() && source.charAt(i) == quote) current.append(source.charAt(i++));
                    else quote = 0;
                }
            } else if (character == '\'' || character == '"' || character == '`') {
                quote = character;
                current.append(character);
                i++;
            } else if (source.startsWith(delimiter, i)) {
                if (!current.toString().isBlank()) result.add(current.toString().trim());
                current.setLength(0);
                i += delimiter.length();
            } else {
                current.append(character);
                i++;
            }
        }
        if (quote != 0 || !current.toString().isBlank()) throw new IllegalArgumentException("Unterminated bootstrap SQL");
        return result;
    }
}
