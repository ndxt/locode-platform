package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.service.SpecialtySearchCatalog;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.util.Map;
import java.util.Set;

@Service
public class SpecialtySearchCatalogImpl implements SpecialtySearchCatalog {
    private final SpecialtyCatalogDao dao;
    private final SpecialtyCatalogGit git;

    public SpecialtySearchCatalogImpl(SpecialtyCatalogDao dao, SpecialtyCatalogGit git) {
        this.dao = dao;
        this.git = git;
    }

    @Override
    public View view() {
        return dao.transaction(() -> {
            JSONObject c = dao.control("catalog", false);
            String index = c.getString("servingIndex");
            if (index == null) throw SpecialtyCatalogDao.inconsistent();
            JSONObject v = dao.control("index:" + index, false);
            if (!"serving".equals(v.get("state")) ||
                    v.getLongValue("appliedSeq") > c.getLongValue("confirmedSeq"))
                throw SpecialtyCatalogDao.inconsistent();
            return new View(index, v.getString("indexUuid"), v.getLongValue("appliedSeq"), v.getLong("applyingSeq"),
                    c.getLongValue("semanticSeq"), c.getLongValue("confirmedSeq"));
        });
    }

    @Override
    public Map<String, JSONObject> tags(long seq, Set<String> keys) {
        if (keys.isEmpty()) return Map.of();
        try {
            return git.tagsByKeys(dao.commit(seq), keys);
        } catch (IOException invalid) { throw SpecialtyCatalogDao.inconsistent(); }
    }
}
