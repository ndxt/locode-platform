package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import net.locode.platform.specialty.service.impl.SpecialtyContent;
import net.locode.platform.specialty.service.impl.SpecialtyCustomerFacet;

import java.util.List;
import java.util.Map;
import java.util.Set;

final class SpecialtySearchQuery {
    private SpecialtySearchQuery() { }
    static final List<String> SUMMARY_FIELDS = List.of("contentHash", "entryId", "version", "title", "kind", "summary", "industryKeys", "businessKeys");
    private static final Set<String> PARAMETERS = Set.of("query", "documentNumber", "clause", "date", "dateFrom", "dateTo", "sourceRole", "sourceSubject", "sourceRef", "sourceMatchMode",
            "limit", "offset", "cursor");
    static final Map<String, String> FACET_FIELDS = Map.of(
            "industry", "industryKeys", "business", "businessKeys", "kind", "kind", "target", "generationTargets",
            "sourceRegion", "sourceRegions", "customerType", "customerType", "customerOwnership", "customerOwnership", "customerSize", "customerSize");

    static int number(JSONObject input, String key, int defaultValue, int min, int max) {
        if (!input.containsKey(key)) return defaultValue;
        Object value = input.get(key);
        SpecialtyContent.check(value instanceof Integer || value instanceof Long, key);
        long number = ((Number) value).longValue();
        SpecialtyContent.check(number >= min && number <= max, key);
        return (int) number;
    }

    static JSONObject term(String field, Object value) {
        return JSONObject.of("term", JSONObject.of(field, value));
    }

    private static JSONObject rankedTerm(String field, String value, String reason) {
        return term(field, JSONObject.of("value", value, "boost", 10, "_name", reason));
    }

    static JSONObject query(JSONObject input) {
        return query(input, SpecialtySourceFilter.from(input));
    }

    static JSONObject query(JSONObject input, SpecialtySourceFilter sources) {
        for (String key : input.keySet()) SpecialtyContent.check(FACET_FIELDS.containsKey(key) || PARAMETERS.contains(key), key);
        JSONArray filters = new JSONArray();
        JSONObject date = sources.dateFilter("validityDays");
        boolean broadenDate = sources.broadenDates(input);
        if (date != null && !broadenDate) filters.add(date);
        if (sources.restrictsCitations()) filters.add(sources.nestedQuery(sources.discovery() ?
                SpecialtySourceFilter.Selection.DISCOVER : SpecialtySourceFilter.Selection.STRICT));
        if (input.containsKey("sourceRegion")) filters.add(term("sourceRegions", SpecialtyContent.sourceRegion(input.get("sourceRegion"))));
        for (var facet : SpecialtyCustomerFacet.readFilters(input).entrySet()) filters.add(term(facet.getKey().filterField(), facet.getValue()));
        for (String dim : List.of("industry", "business")) {
            if (!input.containsKey(dim)) continue;
            Object raw = input.get(dim);
            List<String> values = raw instanceof JSONArray ? SpecialtyContent.strings(raw, dim, true) : List.of(SpecialtyContent.text(raw, dim));
            filters.add(JSONObject.of("terms", JSONObject.of(dim + "LabelKeys", values.stream().map(SpecialtySearchProjection::digest).distinct().toList())));
        }
        for (String key : List.of("kind", "target")) {
            if (input.containsKey(key)) filters.add(term(FACET_FIELDS.get(key), SpecialtyContent.text(input.get(key), key)));
        }
        JSONObject bool = JSONObject.of("filter", filters);
        if (input.containsKey("query") && !sources.standardQuery()) {
            String query = SpecialtyContent.text(input.get("query"), "query").strip();
            String code = SpecialtySearchProjection.digest(SpecialtySearchProjection.identifier(query));
            JSONArray paths = JSONArray.of(rankedTerm("nameKeys", SpecialtySearchProjection.nameKey(query), "name"),
                    rankedTerm("documentNumberKeys", code, "documentNumber"), rankedTerm("fieldCodeKeys", code, "fieldCode"));
            if (query.length() <= 2048) {
                paths.add(rankedTerm("entryId", query, "entryId"));
                paths.add(rankedTerm("sourceRefs", query, "sourceRef"));
                paths.add(rankedTerm("sourceAnchorKeys", query, "sourceAnchor"));
                paths.add(JSONObject.of("multi_match", JSONObject.of("query", query, "type", "cross_fields", "operator", "and",
                        "fields", List.of("title^5", "aliases^4", "summary^2", "tagText", "body", "sourceText"), "_name", "fullText")));
                paths.add(JSONObject.of("match_phrase", JSONObject.of("title", JSONObject.of("query", query, "boost", 5, "_name", "titlePhrase"))));
                // Natural-language questions contain connecting words that rarely appear together in a title.
                // Keep exact matches ahead of partial matches. Short codes and short phrases retain their precision.
                int length = query.codePointCount(0, query.length());
                if (length >= 5 && query.codePoints().anyMatch(ch -> Character.UnicodeScript.of(ch) == Character.UnicodeScript.HAN)) {
                    paths.add(JSONObject.of("multi_match", JSONObject.of("query", query, "type", "best_fields",
                            "fields", List.of("title^7", "aliases^5", "summary^3", "tagText^2", "sourceText", "body"),
                            "tie_breaker", 0.25, "minimum_should_match", "2<55% 6<30% 12<20%", "boost", 0.8, "_name", "relatedTerms")));
                    paths.add(JSONObject.of("match", JSONObject.of("characterText", JSONObject.of("query", query,
                            "minimum_should_match", "2<65% 8<50% 18<40%", "boost", 0.12, "_name", "relatedCharacters"))));
                }
                if (length == 1) {
                    paths.add(JSONObject.of("match", JSONObject.of("characterText", JSONObject.of("query", query, "boost", 0.3, "_name", "character"))));
                }
            }
            bool.put("should", paths);
            bool.put("minimum_should_match", 1);
        }
        return sources.ranked(JSONObject.of("bool", bool), broadenDate, input.getString("query"));
    }
}
