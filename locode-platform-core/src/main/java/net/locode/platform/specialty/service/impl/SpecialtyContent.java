package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PublicationDigest;

import java.net.URI;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;

/** Strict allowlists separate public entry/card fields from private evidence before any Git write. */
public final class SpecialtyContent {
    private static final Pattern ID = Pattern.compile("[a-z0-9][a-z0-9._-]{0,95}");
    private static final Pattern TOKEN = Pattern.compile("[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}");
    private static final Pattern RESERVED = Pattern.compile("(con|prn|aux|nul|com[1-9]|lpt[1-9])(\\..*)?");
    private static final Pattern VERSION = Pattern.compile("(0|[1-9][0-9]{0,8})(\\.(0|[1-9][0-9]{0,8})){2}");
    private static final Set<String> SOURCE_TYPES = Set.of("legislation", "policy", "standard", "project-experience", "synthetic-example");
    private static final Set<String> ABSENT_DOCUMENT_NUMBERS = Set.of("无", "无文号", "无编号", "未编号", "未编文号", "暂无", "不详", "未知",
            "无正式文号", "不适用", "unknown", "none", "null", "n/a", "na", "unnumbered", "-", "—");
    private static final Pattern INVALID_POINTER_ESCAPE = Pattern.compile("~(?![01])");
    private static final Set<String> TARGETS = Set.of("requirement", "ontology", "table-design");
    static final List<String> DIMENSIONS = List.of("industry", "business");

    private SpecialtyContent() {}

    static JSONObject copy(JSONObject input) {
        return JSON.parseObject(JSON.toJSONString(input, JSONWriter.Feature.WriteMapNullValue));
    }

    static String hash(Object value) { return PublicationDigest.digest(value); }

    public static ObjectException error(int code, String key, Object... args) {
        return new ObjectException(code, I18nSupport.getMessage("error.specialty." + key, args));
    }

    public static void check(boolean valid, String field) {
        if (!valid) throw error(ObjectException.DATA_VALIDATE_ERROR, "invalid", field);
    }

    public static String text(Object value, String field) {
        check(value instanceof String s && !s.isBlank(), field);
        return (String) value;
    }

    static String token(Object value, String field) {
        String id = text(value, field);
        check(TOKEN.matcher(id).matches(), field);
        return id;
    }

    static JSONObject object(Object value, String field) {
        check(value instanceof JSONObject, field);
        return (JSONObject) value;
    }

    static JSONArray array(Object value, String field, boolean nonempty) {
        check(value instanceof JSONArray a && (!nonempty || !a.isEmpty()), field);
        return (JSONArray) value;
    }

    public static List<String> strings(Object value, String field, boolean nonempty) {
        return array(value, field, nonempty).stream().map(item -> text(item, field)).toList();
    }

    static void fields(JSONObject obj, String required, String optional) {
        Set<String> keys = new HashSet<>(Arrays.asList(required.split(" ")));
        for (String key : keys) check(obj.containsKey(key), key);
        if (!optional.isEmpty()) keys.addAll(Arrays.asList(optional.split(" ")));
        for (String key : obj.keySet()) check(keys.contains(key), key);
    }

    private static void textFields(JSONObject obj, String required) {
        fields(obj, required, "");
        for (String key : obj.keySet()) text(obj.get(key), key);
    }

    static String ref(JSONObject obj) {
        return obj.getString(obj.containsKey("entryId") ? "entryId" : "sourceId") + "@" + obj.getString("version");
    }

    static String entryId(Object value) {
        String id = text(value, "entryId");
        check(ID.matcher(id).matches() && !id.endsWith(".") && !RESERVED.matcher(id).matches(), "entryId");
        return id;
    }

    private static void identity(Object rawId, Object version) {
        entryId(rawId);
        check(version instanceof String s && VERSION.matcher(s).matches(), "version");
    }

    public static LocalDate date(Object raw, String field) {
        String value = text(raw, field);
        check(value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"), field);
        try {
            return LocalDate.parse(value);
        } catch (DateTimeException invalid) {
            throw error(ObjectException.DATA_VALIDATE_ERROR, "invalid", field);
        }
    }

    private static void validateCard(JSONObject card) {
        fields(card, "schemaVersion sourceId version sourceKind title anchors", "issuer documentNumber documentNumberStatus publishedOn officialUrl");
        identity(card.get("sourceId"), card.get("version"));
        check("1".equals(card.get("schemaVersion")), "schemaVersion");
        String kind = text(card.get("sourceKind"), "sourceKind");
        check(SOURCE_TYPES.contains(kind), "sourceKind");
        text(card.get("title"), "title");
        boolean governmentDocument = "legislation".equals(kind) || "policy".equals(kind);
        boolean formal = governmentDocument || "standard".equals(kind);
        for (String key : List.of("issuer", "publishedOn", "officialUrl")) {
            if (formal || card.containsKey(key)) text(card.get(key), key);
        }
        if (card.containsKey("documentNumberStatus")) {
            check(governmentDocument && "unnumbered".equals(card.get("documentNumberStatus"))
                    && !card.containsKey("documentNumber"), "documentNumberStatus");
        } else if (formal || card.containsKey("documentNumber")) {
            String number = text(card.get("documentNumber"), "documentNumber");
            check(!ABSENT_DOCUMENT_NUMBERS.contains(number.strip().toLowerCase(Locale.ROOT)), "documentNumber");
        }
        if (card.containsKey("publishedOn")) date(card.get("publishedOn"), "publishedOn");
        if (card.containsKey("officialUrl")) {
            try {
                URI url = URI.create(card.getString("officialUrl"));
                check(("https".equalsIgnoreCase(url.getScheme()) || "http".equalsIgnoreCase(url.getScheme()))
                        && url.getHost() != null && url.getUserInfo() == null, "officialUrl");
            } catch (IllegalArgumentException invalid) {
                throw error(ObjectException.DATA_VALIDATE_ERROR, "invalid", "officialUrl");
            }
        }
        Set<String> anchors = new HashSet<>();
        for (Object item : array(card.get("anchors"), "anchors", true)) {
            JSONObject anchor = object(item, "anchor");
            fields(anchor, "id locator", "text");
            check(anchors.add(token(anchor.get("id"), "id")), "anchors.id");
            text(anchor.get("locator"), "locator");
            if (anchor.containsKey("text")) text(anchor.get("text"), "text");
        }
    }

    public static String sourceRegion(Object raw) {
        String[] parts = text(raw, "sourceRegion").strip().split("/", -1);
        check(parts.length <= 2, "sourceRegion");
        for (int index = 0; index < parts.length; index++) {
            parts[index] = parts[index].strip();
            check(!parts[index].isEmpty() && parts[index].length() <= 80
                    && parts[index].chars().noneMatch(Character::isISOControl), "sourceRegion");
        }
        return String.join("/", parts);
    }

    private static void applicability(JSONObject value) {
        fields(value, "conditions exceptions validity", "");
        strings(value.get("conditions"), "conditions", false);
        strings(value.get("exceptions"), "exceptions", false);
        validity(object(value.get("validity"), "validity"));
    }

    private static void validity(JSONObject validity) {
        if ("period".equals(validity.get("mode"))) {
            fields(validity, "mode from", "until");
            LocalDate start = date(validity.get("from"), "from");
            if (validity.containsKey("until")) check(start.isBefore(date(validity.get("until"), "until")), "until");
        } else {
            fields(validity, "mode", "");
            check("reference".equals(validity.get("mode")) || "unknown".equals(validity.get("mode")), "validity.mode");
        }
    }

    private static void details(String kind, JSONObject details) {
        switch (kind) {
            case "term" -> {
                fields(details, "definition distinctions", "");
                text(details.get("definition"), "definition");
                strings(details.get("distinctions"), "distinctions", false);
            }
            case "business-rule" -> textFields(details, "when consequence");
            case "business-pattern", "acceptance-method" -> {
                String name = kind.equals("business-pattern") ? "steps" : "cases";
                fields(details, name, "");
                for (Object row : array(details.get(name), name, true)) {
                    textFields(object(row, name), name.equals("steps") ? "role action result" : "given expect");
                }
            }
            case "ontology-fragment" -> {
                fields(details, "elements links", "");
                Set<String> keys = new HashSet<>();
                for (Object row : array(details.get("elements"), "elements", true)) {
                    JSONObject element = object(row, "element");
                    textFields(element, "key name type");
                    check(keys.add(element.getString("key")), "elements.key");
                }
                for (Object row : array(details.get("links"), "links", false)) {
                    JSONObject link = object(row, "link");
                    textFields(link, "from to cardinality");
                    check(keys.contains(link.getString("from")) && keys.contains(link.getString("to")), "links");
                }
            }
            case "table-pattern" -> {
                fields(details, "entities relationships", "");
                Map<String, List<String>> columns = new HashMap<>();
                for (Object row : array(details.get("entities"), "entities", true)) {
                    JSONObject entity = object(row, "entity");
                    fields(entity, "key columns constraints", "");
                    String key = text(entity.get("key"), "key");
                    check(columns.put(key, strings(entity.get("columns"), "columns", true)) == null, "entities.key");
                    strings(entity.get("constraints"), "constraints", false);
                }
                for (Object row : array(details.get("relationships"), "relationships", false)) {
                    JSONObject link = object(row, "relationship");
                    textFields(link, "from to fromColumn toColumn");
                    for (String end : List.of("from", "to")) {
                        check(columns.getOrDefault(link.getString(end), List.of()).contains(link.getString(end + "Column")), "relationships");
                    }
                }
            }
            default -> check(false, "kind");
        }
    }

    static JSONObject normalize(Object rawEntry, Object rawSources) {
        JSONObject entry = copy(object(rawEntry, "entry"));
        fields(entry, "schemaVersion entryId version kind title summary bodyMarkdown aliases tags applicability details generationTargets generationGuidance sourceRefs relations openQuestions", "customerContext sourceRegion");
        check("1".equals(entry.get("schemaVersion")), "schemaVersion");
        identity(entry.get("entryId"), entry.get("version"));
        for (String field : List.of("kind", "title", "summary", "bodyMarkdown")) text(entry.get(field), field);
        entry.put("bodyMarkdown", entry.getString("bodyMarkdown").replace("\r\n", "\n").replace('\r', '\n'));
        for (String field : List.of("aliases", "openQuestions")) strings(entry.get(field), field, false);
        normalizeTags(object(entry.get("tags"), "tags"));
        if (entry.containsKey("customerContext")) {
            SpecialtyCustomerFacet.validateContext(object(entry.get("customerContext"), "customerContext"));
        }
        if (entry.containsKey("sourceRegion")) entry.put("sourceRegion", sourceRegion(entry.get("sourceRegion")));
        applicability(object(entry.get("applicability"), "applicability"));
        details(entry.getString("kind"), object(entry.get("details"), "details"));
        Set<String> targets = new TreeSet<>(strings(entry.get("generationTargets"), "generationTargets", true));
        check(TARGETS.containsAll(targets), "generationTargets");
        entry.put("generationTargets", new JSONArray(targets));
        JSONObject guidance = object(entry.get("generationGuidance"), "generationGuidance");
        check(guidance.keySet().equals(targets), "generationGuidance");
        for (Object value : guidance.values()) text(value, "generationGuidance");
        for (Object item : array(entry.get("relations"), "relations", false)) {
            JSONObject relation = object(item, "relation");
            fields(relation, "type ref", "");
            check(Set.of("uses", "refines", "exception-to", "supersedes", "conflicts-with").contains(text(relation.get("type"), "type")), "relations.type");
            String target = text(relation.get("ref"), "ref");
            String[] parts = target.split("@", -1);
            check(parts.length == 2 && !target.equals(ref(entry)), "relations.ref");
            identity(parts[0], parts[1]);
        }
        JSONArray sources = array(rawSources, "sources", true);
        Map<String, JSONObject> cards = new HashMap<>();
        for (Object item : sources) {
            JSONObject card = object(item, "source");
            validateCard(card);
            check(cards.put(ref(card), card) == null, "sources.ref");
        }
        JSONArray references = array(entry.get("sourceRefs"), "sourceRefs", true);
        // Resolve against the author's entry before adding any generated source digests.
        for (Object item : references) {
            JSONObject link = object(item, "sourceRef");
            for (Object path : array(link.get("supports"), "supports", true)) {
                check(path instanceof String pointer && pointerExists(entry, pointer), "supports");
            }
        }
        Set<String> used = new HashSet<>();
        for (Object item : references) {
            JSONObject link = object(item, "sourceRef");
            fields(link, "ref anchor supports claim role subjects validity", "contentHash");
            JSONObject card = cards.get(link.get("ref"));
            check(card != null && card.getJSONArray("anchors").stream().map(o -> (JSONObject)o)
                    .anyMatch(anchor -> anchor.get("id").equals(link.get("anchor"))), "sourceRefs.anchor");
            used.add(ref(card));
            text(link.get("claim"), "claim");
            check(Set.of("primary", "transition", "context").contains(text(link.get("role"), "role")), "role");
            strings(link.get("subjects"), "subjects", true);
            validity(object(link.get("validity"), "validity"));
            String hash = hash(card);
            check(!link.containsKey("contentHash") || hash.equals(link.get("contentHash")), "sourceRefs.contentHash");
            link.put("contentHash", hash);
        }
        check(used.equals(cards.keySet()), "sources");
        return JSONObject.of("entry", entry, "sources", sources, "contentHash", hash(entry));
    }

    static void normalizeTags(JSONObject tags) {
        fields(tags, "industry business", "");
        for (String dim : DIMENSIONS) {
            tags.put(dim, new JSONArray(new TreeSet<>(strings(tags.get(dim), dim, true))));
        }
    }

    static JSONArray suggestions(Object raw, JSONObject entry) {
        JSONArray result = array(raw, "suggestions", false);
        for (Object item : result) {
            JSONObject suggestion = object(item, "suggestion");
            textFields(suggestion, "field sourceRef anchor change reason");
            check(pointerExists(entry, suggestion.getString("field")), "suggestions.field");
            check(entry.getJSONArray("sourceRefs").stream().map(o -> (JSONObject)o).anyMatch(link ->
                    link.get("ref").equals(suggestion.get("sourceRef")) && link.get("anchor").equals(suggestion.get("anchor"))), "suggestions.anchor");
        }
        return result;
    }

    private static boolean pointerExists(JSONObject entry, String pointer) {
        if (pointer.isEmpty()) return true;
        if (!pointer.startsWith("/") || INVALID_POINTER_ESCAPE.matcher(pointer).find()) return false;
        Object current = entry;
        for (String part : pointer.substring(1).split("/", -1)) {
            String key = part.replace("~1", "/").replace("~0", "~");
            if (current instanceof JSONObject object) current = object.get(key);
            else if (current instanceof JSONArray array && key.matches("0|[1-9][0-9]{0,8}") && Integer.parseInt(key) < array.size()) {
                current = array.get(Integer.parseInt(key));
            } else return false;
            if (current == null) return false;
        }
        return true;
    }

    static int compareVersion(String left, String right) {
        String[] a = left.split("\\.");
        String[] b = right.split("\\.");
        for (int i = 0; i < 3; i++) {
            int compare = Integer.compare(Integer.parseInt(a[i]), Integer.parseInt(b[i]));
            if (compare != 0) return compare;
        }
        return 0;
    }
}
