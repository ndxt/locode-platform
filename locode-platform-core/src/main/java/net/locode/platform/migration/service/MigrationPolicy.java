package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

import java.util.Date;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

public final class MigrationPolicy {
    public static final String APPLICATION = "P5r46zx8";
    public static final String TENANT = "Txuy9xgj";
    public static final String SOURCE = "7jFPWQVQThagZUqYdhB9Sg";

    public static final Set<String> MENU_IDS = Set.of("P5r46zx8-bdm", "P5r46zx8-bdm-overview", "P5r46zx8-bdm-units",
            "P5r46zx8-bdm-users", "P5r46zx8-bdm-roles", "P5r46zx8-bdm-dictionaries", "P5r46zx8-bdm-positions",
            "P5r46zx8-bdm-user-units", "P5r46zx8-bdm-user-roles", "P5r46zx8-bdm-runs");

    private MigrationPolicy() { }

    public static ObjectException error(String reason) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.migration." + reason));
    }

    public static String rolePeriod(Date start, Date end, Date now) {
        if (start != null && start.after(now) || end != null && !end.after(now)) {
            return "HISTORICAL";
        }
        return end != null ? "CONFLICT" : "ACTIVE";
    }

    public static String hierarchyProblem(String key, Map<String, JSONObject> units,
                                          Set<String> confirmedRoots) {
        Set<String> visited = new HashSet<>();
        String current = key;
        while (current != null && !current.isBlank()) {
            if (!visited.add(current)) {
                return "UNIT_CYCLE";
            }
            if (confirmedRoots.contains(current)) {
                return null;
            }
            JSONObject row = units.get(current);
            if (row == null) {
                return "MISSING_PARENT";
            }
            current = row.getString("parentunit");
        }
        return "ROOT_MAPPING_REQUIRED";
    }
}
