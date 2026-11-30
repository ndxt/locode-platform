package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import net.locode.platform.specialty.service.impl.SpecialtyContent;

import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

/** One predicate shared by the ES nested filter and the in-process selection of matching public evidence. */
record SpecialtySourceFilter(JSONObject terms, String numberKey, String familyKey, Long firstDay, Long lastDay, boolean discovery, boolean standardQuery) {
    private static final List<String> PUBLIC_FIELDS = List.of("ref", "anchor", "contentHash", "supports",
            "documentNumber", "documentNumberStatus", "locator", "role", "claim", "subjects", "validity");

    static SpecialtySourceFilter from(JSONObject input) {
        Long first = day(input, "dateFrom");
        Long last = day(input, "dateTo");
        if (input.containsKey("date")) {
            SpecialtyContent.check(first == null && last == null, "date");
            first = day(input, "date");
            last = first;
        }
        SpecialtyContent.check(first == null || last == null || first <= last, "dateTo");
        String mode = input.containsKey("sourceMatchMode") ? SpecialtyContent.text(input.get("sourceMatchMode"), "sourceMatchMode") : "discovery";
        SpecialtyContent.check(Set.of("discovery", "strict").contains(mode), "sourceMatchMode");
        JSONObject terms = new JSONObject();
        String numberKey = null;
        String familyKey = null;
        String number = input.containsKey("documentNumber") ? SpecialtyContent.text(input.get("documentNumber"), "documentNumber") : null;
        boolean discovery = "discovery".equals(mode);
        boolean standardQuery = false;
        SpecialtySearchProjection.StandardNumber standard = null;
        if (number != null) {
            standard = SpecialtySearchProjection.standardNumber(number);
        } else if (input.containsKey("query")) {
            String query = SpecialtyContent.text(input.get("query"), "query");
            standard = SpecialtySearchProjection.standardNumber(query);
            // An unversioned family is a discovery request. Strict lookup still requires an exact designation.
            if (standard != null) {
                standardQuery = true;
                number = query;
            }
        }
        if (number != null) {
            boolean familyOnly = discovery && standard != null && !standard.versioned();
            if (!familyOnly) numberKey = SpecialtySearchProjection.digest(SpecialtySearchProjection.identifier(number));
            if (standard != null && (familyOnly || !input.containsKey("sourceRef"))) familyKey = standard.family();
        }
        if (input.containsKey("clause")) {
            SpecialtyContent.check(number != null || input.containsKey("sourceRef"), "clause");
            terms.put("clauseKeys", SpecialtySearchProjection.clauseKey(SpecialtyContent.text(input.get("clause"), "clause")));
        }
        if (input.containsKey("sourceRole")) {
            String role = SpecialtyContent.text(input.get("sourceRole"), "sourceRole");
            SpecialtyContent.check(Set.of("primary", "transition", "context").contains(role), "sourceRole");
            terms.put("role", role);
        }
        if (input.containsKey("sourceSubject")) {
            String subject = SpecialtyContent.text(input.get("sourceSubject"), "sourceSubject");
            terms.put("subjectKeys", SpecialtySearchProjection.nameKey(subject));
        }
        if (input.containsKey("sourceRef")) {
            String value = SpecialtyContent.text(input.get("sourceRef"), "sourceRef").strip();
            String[] parts = value.split("#", -1);
            SpecialtyContent.check(parts.length <= 2 && !parts[0].isBlank() &&
                    (parts.length == 1 || !parts[1].isBlank()), "sourceRef");
            terms.put("ref", parts[0]);
            if (parts.length == 2) terms.put("anchor", parts[1]);
        }
        return new SpecialtySourceFilter(terms, numberKey, familyKey, first, last, discovery, standardQuery);
    }

    private static Long day(JSONObject input, String field) {
        return input.containsKey(field) ? SpecialtyContent.date(input.get(field), field).toEpochDay() : null;
    }

    boolean restrictsCitations() {
        return numberKey != null || familyKey != null || !terms.isEmpty();
    }

    JSONObject dateFilter(String field) {
        if (firstDay == null && lastDay == null) return null;
        JSONObject bounds = new JSONObject();
        if (firstDay != null) bounds.put("gte", firstDay);
        if (lastDay != null) bounds.put("lte", lastDay);
        bounds.put("relation", "INTERSECTS");
        return JSONObject.of("range", JSONObject.of(field, bounds));
    }

    boolean dated() {
        return firstDay != null || lastDay != null;
    }

    boolean broadenDates(JSONObject input) {
        return discovery && dated() && (restrictsCitations() || input.containsKey("query"));
    }

    enum Selection { DISCOVER, STRICT, APPLICABLE, SAME_NUMBER }

    private boolean requirePrimary(Selection selection) {
        if (terms.containsKey("role")) return false;
        return selection == Selection.APPLICABLE || (selection == Selection.STRICT && dated()
                && (numberKey != null || terms.containsKey("ref")));
    }

    private boolean requireDate(Selection selection) {
        return dated() && (selection == Selection.STRICT || selection == Selection.APPLICABLE);
    }

    JSONObject nestedQuery(Selection selection) {
        JSONArray filters = new JSONArray();
        terms.forEach((field, value) -> filters.add(SpecialtySearchQuery.term("citations." + field, value)));
        if (numberKey != null) {
            JSONObject numbered = SpecialtySearchQuery.term("citations.numberKey", numberKey);
            if (selection == Selection.DISCOVER && familyKey != null) {
                filters.add(JSONObject.of("bool", JSONObject.of("minimum_should_match", 1,
                        "should", JSONArray.of(numbered, SpecialtySearchQuery.term("citations.familyKey", familyKey)))));
            } else {
                filters.add(numbered);
            }
        }
        if (numberKey == null && familyKey != null) {
            filters.add(SpecialtySearchQuery.term("citations.familyKey", familyKey));
            if (selection == Selection.APPLICABLE && !dated()) filters.add(JSONObject.of("match_none", new JSONObject()));
        }
        if (requirePrimary(selection)) filters.add(SpecialtySearchQuery.term("citations.role", "primary"));
        if (requireDate(selection)) filters.add(dateFilter("citations.validityDays"));
        return JSONObject.of("nested", JSONObject.of("path", "citations", "score_mode", "none",
                "query", JSONObject.of("bool", JSONObject.of("filter", filters))));
    }

    JSONObject ranked(JSONObject broad, boolean broadenDate, String query) {
        if (!discovery || (!restrictsCitations() && !broadenDate)) return broad;
        JSONArray tiers = new JSONArray();
        if (restrictsCitations()) {
            tiers.add(weight(nestedQuery(Selection.APPLICABLE), 4));
            if (numberKey != null && familyKey != null) {
                JSONObject same = nestedQuery(Selection.SAME_NUMBER);
                tiers.add(weight(same, 1));
                if (dated()) tiers.add(weight(JSONObject.of("bool", JSONObject.of("filter",
                        JSONArray.of(same, dateFilter("validityDays")))), 2));
            }
        } else {
            // Free text still answers the question when its best historical source predates this business date.
            // A modest date preference breaks close scores; an exact title/alias keeps precedence.
            broad = JSONObject.of("function_score", JSONObject.of("query", broad, "functions", JSONArray.of(
                    JSONObject.of("filter", dateFilter("validityDays"), "weight", 1.15),
                    JSONObject.of("weight", 1)), "score_mode", "max", "boost_mode", "multiply"));
            tiers.add(weight(SpecialtySearchQuery.term("nameKeys", SpecialtySearchProjection.nameKey(query)), 2));
        }
        // Bound text scores monotonically below 1; an arbitrarily high BM25 cannot cross a named-evidence tier.
        JSONObject scored = JSONObject.of("script_score", JSONObject.of("query", broad,
                "script", JSONObject.of("source", "_score / (1.0 + _score)")));
        return JSONObject.of("bool", JSONObject.of("must", JSONArray.of(scored), "should", tiers));
    }

    private static JSONObject weight(JSONObject filter, int boost) {
        return JSONObject.of("constant_score", JSONObject.of("filter", filter, "boost", boost));
    }

    String entryDateMatch(JSONObject validity) {
        JSONObject days = SpecialtySearchProjection.validityDays(validity);
        if (days == null) return "unknown";
        return overlaps(days) ? "in-period" : "out-of-period";
    }

    private boolean overlaps(JSONObject days) {
        return days != null && (firstDay == null || firstDay < days.getLongValue("lt"))
                && (lastDay == null || lastDay >= days.getLongValue("gte"));
    }

    JSONArray matching(JSONArray citations, JSONObject entryValidity) {
        JSONArray result = new JSONArray();
        for (JSONObject citation : citations.toList(JSONObject.class)) {
            if (!matches(citation, discovery ? Selection.DISCOVER : Selection.STRICT)) continue;
            JSONObject evidence = new JSONObject();
            for (String key : PUBLIC_FIELDS) {
                if (citation.containsKey(key)) evidence.put(key, citation.get(key));
            }
            JSONArray reasons = reasons(citation, entryValidity);
            evidence.put("match", reasons.isEmpty() ? "applicable" : "related");
            evidence.put("reasons", reasons);
            evidence.put("entryValidity", entryValidity);
            result.add(evidence);
        }
        result.sort(Comparator.comparing(row -> !"applicable".equals(((JSONObject)row).get("match"))));
        return result;
    }

    private JSONArray reasons(JSONObject citation, JSONObject entryValidity) {
        JSONArray reasons = new JSONArray();
        if (numberKey == null && familyKey != null && !dated()) reasons.add("edition-unspecified");
        if (numberKey != null && !numberKey.equals(citation.get("numberKey"))) reasons.add("different-edition");
        if (requirePrimary(Selection.APPLICABLE) && !"primary".equals(citation.get("role"))) {
            reasons.add(citation.get("role") == null ? "unverified-role" : "supporting-role");
        }
        if (dated() && !overlaps(citation.getJSONObject("validityDays"))) {
            JSONObject entryDays = SpecialtySearchProjection.validityDays(entryValidity);
            JSONObject linkDays = SpecialtySearchProjection.validityDays(citation.getJSONObject("validity"));
            if (!overlaps(entryDays)) reasons.add(entryDays == null ? "entry-period-unknown" : "entry-period-mismatch");
            if (!overlaps(linkDays)) reasons.add(linkDays == null ? "unverified-period" : "source-period-mismatch");
            if (overlaps(entryDays) && overlaps(linkDays)) reasons.add("no-common-period");
        }
        return reasons;
    }

    private boolean matches(JSONObject citation, Selection selection) {
        for (var restriction : terms.entrySet()) {
            Object value = citation.get(restriction.getKey());
            Object required = restriction.getValue();
            boolean matches = value instanceof Collection<?> values ? values.contains(required) : required.equals(value);
            if (!matches) return false;
        }
        if (numberKey == null && familyKey != null && !familyKey.equals(citation.get("familyKey"))) return false;
        if (numberKey != null && !numberKey.equals(citation.get("numberKey"))
                && !(selection == Selection.DISCOVER && familyKey != null && familyKey.equals(citation.get("familyKey")))) return false;
        if (requirePrimary(selection) && !"primary".equals(citation.get("role"))) return false;
        return !requireDate(selection) || overlaps(citation.getJSONObject("validityDays"));
    }
}
