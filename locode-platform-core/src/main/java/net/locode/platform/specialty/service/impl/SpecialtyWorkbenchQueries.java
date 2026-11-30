package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.po.SpecialtyOperation;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;

import java.util.HexFormat;
import java.util.List;
import java.util.Set;

final class SpecialtyWorkbenchQueries {
    private final SpecialtyCatalogDao dao;
    private final SpecialtyPrivateArchive archive;

    SpecialtyWorkbenchQueries(SpecialtyCatalogDao dao, SpecialtyPrivateArchive archive) {
        this.dao = dao;
        this.archive = archive;
    }

    JSONObject candidate(String id) {
        return candidate(id, dao.candidateSnapshots(List.of(id), false).getJSONObject(id));
    }

    JSONObject candidate(String id, JSONObject ref) {
        if (ref == null) return null;
        JSONObject item = archive.load(ref, "candidate");
        if (!id.equals(item.getString("candidateId"))) throw SpecialtyCatalogDao.inconsistent();
        return item;
    }

    JSONObject operation(String id) {
        SpecialtyOperation row = dao.operation(id);
        if (row == null) return null;
        JSONObject receipt = JSONObject.of("action", row.getActionCode(), "actor", row.getActorCode(),
                "channel", row.getChannelCode(), "key", HexFormat.of().formatHex(row.getRequestHash()),
                "status", row.getStateCode(), "releaseId", row.getReleaseId());
        if ("succeeded".equals(row.getStateCode())) {
            JSONObject stored = row.getResultJson();
            if (stored == null || !"operationResult".equals(stored.getString("kind"))) throw SpecialtyCatalogDao.inconsistent();
            receipt.put("result", archive.load(stored.getJSONObject("object"), "result"));
        }
        return receipt;
    }

    JSONObject list(JSONObject filters, SpecialtyActor actor) {
        if (filters.containsKey("status")) {
            String status = SpecialtyContent.text(filters.get("status"), "status");
            SpecialtyContent.check(Set.of("draft", "published", "withdrawn").contains(status), "status");
        }
        long from = integer(filters, "updatedFrom", -1, 0, Long.MAX_VALUE);
        long before = integer(filters, "updatedBefore", Long.MAX_VALUE, 0, Long.MAX_VALUE);
        SpecialtyContent.check(from < before, "updatedBefore");
        JSONObject page = JSONObject.of("limit", integer(filters, "limit", 30, 1, 200),
                "offset", integer(filters, "offset", 0, 0, Integer.MAX_VALUE));
        return dao.listCandidates(filters, page, actor.external());
    }

    private static long integer(JSONObject input, String field, long fallback, long min, long max) {
        if (!input.containsKey(field)) return fallback;
        Object value = input.get(field);
        SpecialtyContent.check(value instanceof Integer || value instanceof Long, field);
        long number = ((Number) value).longValue();
        SpecialtyContent.check(number >= min && number <= max, field);
        return number;
    }
}
