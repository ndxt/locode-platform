package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import net.locode.platform.specialty.service.impl.SpecialtyCustomerFacet;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Public projection of a single stable ID at a confirmed commit. Never copies an unlisted field. */
public final class SpecialtySearchProjection {
    private SpecialtySearchProjection() { }

    private static final int FIRST_DAY = (int) LocalDate.of(0, 1, 1).toEpochDay();
    private static final int END_DAY = (int) LocalDate.of(10000, 1, 1).toEpochDay();
    private static final Pattern SPACES = Pattern.compile("(?U)\\s+");
    // Keep the issuing scheme, standard series and part. Only formally numbered standard cards contribute a family.
    private static final Pattern STANDARD_EDITION = Pattern.compile(
            "^((?:GB(?:/(?:T|Z))?|GBJ|DB[0-9]{2,6}(?:/T)?|(?:JGJ|CJJ|JTG|JT|GA|YY|WS|NY|SC|SL|DL|HG|HJ|QB|SB|SN|JC|JB|LY|CJ|NB|SY|TB|YB|YD|FZ|BB|HY|DZ|MH|GBZ|AQ)(?:/T)?)[0-9]+(?:\\.[0-9]+)*)(?:-([0-9]{4}))?$");
    private static final Pattern INTERNATIONAL_EDITION = Pattern.compile(
            "^((?:ISO/IEC|ISO|IEC|ENISO|EN)[0-9]+(?:-[0-9]+)*)(?::([0-9]{4}))?$");
    private static final Pattern CLAUSE = Pattern.compile("第[〇零一二三四五六七八九十百千万0-9]+条(?:之[〇零一二三四五六七八九十百千万0-9]+)?|(?<![.0-9])[0-9]{1,3}(?:\\.[0-9]{1,3})+(?![.0-9])");

    public static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    public static String tagKey(String dimension, String id) {
        return digest(JSON.toJSONString(List.of(dimension, id)));
    }

    static String nameKey(String value) {
        String normalized = Normalizer.normalize(value, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        return digest(SPACES.matcher(normalized).replaceAll(" ").strip());
    }

    static String identifier(String value) {
        String normalized = Normalizer.normalize(value, Normalizer.Form.NFKC).toUpperCase(Locale.ROOT);
        return SPACES.matcher(normalized.replaceAll("[\\p{Pd}−]", "-")).replaceAll("");
    }

    static String clauseKey(String clause) {
        return digest(identifier(clause));
    }

    record StandardNumber(String family, boolean versioned) { }

    static StandardNumber standardNumber(String number) {
        String normalized = identifier(number);
        Matcher match = STANDARD_EDITION.matcher(normalized);
        if (!match.matches()) {
            match = INTERNATIONAL_EDITION.matcher(normalized);
            if (!match.matches()) return null;
        }
        return new StandardNumber(digest(match.group(1)), match.group(2) != null);
    }

    static JSONObject validityDays(JSONObject validity) {
        if (validity == null) return null;
        return switch (validity.getString("mode")) {
            case "reference" -> JSONObject.of("gte", FIRST_DAY, "lt", END_DAY);
            case "unknown" -> null;
            case "period" -> JSONObject.of("gte", LocalDate.parse(validity.getString("from")).toEpochDay(),
                    "lt", validity.getString("until") == null ? END_DAY : LocalDate.parse(validity.getString("until")).toEpochDay());
            default -> throw new IllegalArgumentException("validity.mode");
        };
    }

    static JSONObject project(JSONObject record, long publishedSeq) {
        JSONObject entry = record.getJSONObject("entry");
        JSONObject doc = JSONObject.of("entryId", entry.getString("entryId"), "version", entry.getString("version"),
                "contentHash", record.getString("contentHash"), "releaseSeq", publishedSeq);
        JSONObject scope = entry.getJSONObject("applicability").getJSONObject("validity");
        doc.put("entryValidity", scope);
        JSONObject validity = validityDays(scope);
        if (validity != null) doc.put("validityDays", validity);
        publicFields(doc, record);
        return doc;
    }

    private static void publicFields(JSONObject output, JSONObject record) {
        JSONObject entry = record.getJSONObject("entry");
        for (String key : List.of("kind", "generationTargets", "title", "summary", "aliases")) output.put(key, entry.get(key));
        output.put("body", searchableContent(entry));
        Set<String> names = new LinkedHashSet<>();
        names.add(nameKey(entry.getString("title")));
        entry.getJSONArray("aliases").toList(String.class).forEach(s -> names.add(nameKey(s)));
        output.put("nameKeys", names);
        String region = entry.getString("sourceRegion");
        if (region != null) output.put("sourceRegions", region.contains("/") ? List.of(region.split("/", 2)[0], region) : List.of(region));
        JSONObject customer = entry.getJSONObject("customerContext");
        if (customer != null) {
            for (SpecialtyCustomerFacet facet : SpecialtyCustomerFacet.values()) {
                String value = facet.entryValue(customer);
                if (value != null) output.put(facet.filterField(), value);
            }
        }
        Set<String> tagText = new LinkedHashSet<>();
        for (String dim : List.of("industry", "business")) {
            Set<String> keys = new LinkedHashSet<>();
            Set<String> labels = new LinkedHashSet<>();
            for (JSONObject tag : record.getJSONArray("tagDefinitions").toList(JSONObject.class)) {
                if (!dim.equals(tag.getString("dimension"))) continue;
                String id = tag.getString("tagId");
                String key = tagKey(dim, id);
                keys.add(key);
                labels.add(id);
                labels.add(tag.getString("label"));
                labels.addAll(tag.getJSONArray("aliases").toList(String.class));
            }
            output.put(dim + "Keys", keys);
            output.put(dim + "LabelKeys", labels.stream().map(SpecialtySearchProjection::digest).toList());
            tagText.addAll(labels);
        }
        output.put("tagText", tagText);
        sources(output, entry, record.getJSONArray("sources"));
        Set<String> codes = new LinkedHashSet<>();
        JSONObject details = entry.getJSONObject("details");
        if ("table-pattern".equals(entry.getString("kind"))) {
            for (JSONObject entity : details.getJSONArray("entities").toList(JSONObject.class)) {
                String key = entity.getString("key");
                codes.add(digest(identifier(key)));
                for (String column : entity.getJSONArray("columns").toList(String.class)) {
                    codes.add(digest(identifier(column)));
                    codes.add(digest(identifier(key + "." + column)));
                }
            }
        }
        output.put("fieldCodeKeys", codes);
    }

    /** Domain authors record conditions, business steps and field meanings in structured public sections too. */
    private static Set<String> searchableContent(JSONObject entry) {
        Set<String> text = new LinkedHashSet<>();
        text.add(entry.getString("bodyMarkdown"));
        addFields(text, entry.getJSONObject("applicability"), "conditions", "exceptions");
        addFields(text, entry.getJSONObject("generationGuidance"), "requirement", "ontology", "table-design");
        JSONObject details = entry.getJSONObject("details");
        switch (entry.getString("kind")) {
            case "term" -> addFields(text, details, "definition", "distinctions");
            case "business-rule" -> addFields(text, details, "when", "consequence");
            case "business-pattern" -> addRows(text, details, "steps", "role", "action", "result");
            case "acceptance-method" -> addRows(text, details, "cases", "given", "expect");
            case "ontology-fragment" -> {
                addRows(text, details, "elements", "key", "name", "type");
                addRows(text, details, "links", "from", "to", "cardinality");
            }
            case "table-pattern" -> {
                addRows(text, details, "entities", "key", "columns", "constraints");
                addRows(text, details, "relationships", "from", "to", "fromColumn", "toColumn");
            }
            default -> throw new IllegalArgumentException("kind");
        }
        return text;
    }

    private static void addRows(Set<String> text, JSONObject details, String field, String... keys) {
        JSONArray rows = details.getJSONArray(field);
        if (rows != null) for (JSONObject row : rows.toList(JSONObject.class)) addFields(text, row, keys);
    }

    private static void addFields(Set<String> text, JSONObject content, String... keys) {
        if (content == null) return;
        for (String key : keys) {
            Object value = content.get(key);
            if (value instanceof String v) text.add(v);
            if (value instanceof JSONArray items) {
                for (Object item : items) if (item instanceof String v) text.add(v);
            }
        }
    }

    private static void sources(JSONObject output, JSONObject entry, JSONArray cards) {
        Map<String, JSONObject> byRef = new HashMap<>();
        Map<String, Map<String, JSONObject>> byAnchor = new HashMap<>();
        for (JSONObject card : cards.toList(JSONObject.class)) {
            String ref = card.getString("sourceId") + "@" + card.getString("version");
            byRef.put(ref, card);
            Map<String, JSONObject> anchors = new HashMap<>();
            for (JSONObject anchor : card.getJSONArray("anchors").toList(JSONObject.class)) anchors.put(anchor.getString("id"), anchor);
            byAnchor.put(ref, anchors);
        }
        Set<String> refs = new LinkedHashSet<>(), anchors = new LinkedHashSet<>(), numbers = new LinkedHashSet<>();
        Set<String> text = new LinkedHashSet<>();
        JSONArray citations = new JSONArray();
        for (JSONObject link : entry.getJSONArray("sourceRefs").toList(JSONObject.class)) {
            String ref = link.getString("ref");
            String anchorId = link.getString("anchor");
            JSONObject card = Objects.requireNonNull(byRef.get(ref), "sourceRefs");
            JSONObject anchor = Objects.requireNonNull(byAnchor.get(ref).get(anchorId), "sourceRefs.anchor");
            refs.add(ref);
            anchors.add(ref + "#" + anchorId);
            String locator = anchor.getString("locator");
            text.add(card.getString("title"));
            text.add(locator);
            if (anchor.containsKey("text")) text.add(anchor.getString("text"));
            String number = card.getString("documentNumber");
            JSONObject citation = JSONObject.of("ref", ref, "anchor", anchorId, "locator", locator);
            for (String field : List.of("contentHash", "supports", "role", "claim", "subjects", "validity")) {
                if (link.containsKey(field)) citation.put(field, link.get(field));
            }
            if (card.containsKey("documentNumberStatus")) citation.put("documentNumberStatus", card.get("documentNumberStatus"));
            if (link.containsKey("claim")) text.add(link.getString("claim"));
            if (link.containsKey("subjects")) {
                List<String> subjects = link.getJSONArray("subjects").toList(String.class);
                text.addAll(subjects);
                citation.put("subjectKeys", subjects.stream().map(SpecialtySearchProjection::nameKey).distinct().toList());
            }
            // A range query must overlap both scopes on the same day. Separate range filters
            // on the entry and the citation would also match disjoint historical periods.
            JSONObject entryDays = output.getJSONObject("validityDays");
            JSONObject linkDays = validityDays(link.getJSONObject("validity"));
            if (entryDays != null && linkDays != null) {
                long start = Math.max(entryDays.getLongValue("gte"), linkDays.getLongValue("gte"));
                long end = Math.min(entryDays.getLongValue("lt"), linkDays.getLongValue("lt"));
                if (start < end) citation.put("validityDays", JSONObject.of("gte", start, "lt", end));
            }
            if (number != null) {
                String key = digest(identifier(number));
                numbers.add(key);
                citation.put("documentNumber", number);
                citation.put("numberKey", key);
                if ("standard".equals(card.getString("sourceKind"))) {
                    StandardNumber standard = standardNumber(number);
                    if (standard != null && standard.versioned()) citation.put("familyKey", standard.family());
                }
                text.add(number);
            }
            Set<String> clauses = new LinkedHashSet<>();
            Matcher match = CLAUSE.matcher(Normalizer.normalize(locator, Normalizer.Form.NFKC));
            while (match.find()) clauses.add(clauseKey(match.group()));
            citation.put("clauseKeys", clauses);
            citations.add(citation);
        }
        output.put("sourceRefs", refs);
        output.put("sourceAnchorKeys", anchors);
        output.put("sourceText", text);
        output.put("documentNumberKeys", numbers);
        output.put("citations", citations);
    }
}
