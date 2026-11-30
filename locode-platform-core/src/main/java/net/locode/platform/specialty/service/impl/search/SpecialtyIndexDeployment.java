package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONObject;
import org.elasticsearch.client.ResponseException;

import net.locode.platform.specialty.dao.SpecialtyCatalogDao;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.List;
import java.util.Objects;

/** Operator-side commands. No public HTTP or MCP action can create or promote an index generation. */
@Component
public class SpecialtyIndexDeployment implements ApplicationRunner {
    private final SpecialtyIndexWorker worker;
    private final SpecialtySearchEngine es;
    private final SpecialtyCatalogDao dao;

    public SpecialtyIndexDeployment(SpecialtyIndexWorker worker, SpecialtySearchEngine es, SpecialtyCatalogDao dao) {
        this.worker = worker;
        this.es = es;
        this.dao = dao;
    }

    @Override
    public void run(ApplicationArguments args) throws IOException {
        if (!args.containsOption("specialty-index-command")) return;
        String command = option(args, "specialty-index-command");
        String index = option(args, "specialty-index");
        switch (command) {
            case "create" -> worker.createGeneration(index, Integer.parseInt(option(args, "specialty-index-shards")),
                    Integer.parseInt(option(args, "specialty-index-replicas")));
            case "adopt-empty" -> worker.adoptEmpty(index, option(args, "specialty-index-uuid"));
            case "activate" -> activate(index, Long.parseLong(option(args, "specialty-verified-seq")));
            case "retire" -> retire(index, option(args, "specialty-index-uuid"));
            default -> throw new IllegalArgumentException("specialty-index-command");
        }
    }

    private static String option(ApplicationArguments args, String name) {
        List<String> values = args.getOptionValues(name);
        if (values == null || values.size() != 1) throw new IllegalArgumentException(name);
        return values.get(0);
    }

    private String alias() throws IOException {
        try {
            var values = es.request("GET", "/_alias/" + SpecialtySearchEngine.ALIAS, null).keySet();
            if (values.size() != 1) throw new IOException("specialty alias has multiple generations");
            return values.iterator().next();
        } catch (ResponseException response) {
            if (response.getResponse().getStatusLine().getStatusCode() == 404) return null;
            throw response;
        }
    }

    /** Stop replaying an old generation after the rollback window. Storage deletion is a separate operator decision. */
    public void retire(String index, String uuid) throws IOException {
        SpecialtySearchEngine.physical(index);
        if (!uuid.equals(es.installedUuid(index)) || index.equals(alias())) throw SpecialtyCatalogDao.inconsistent();
        dao.transaction(() -> {
            var catalog = dao.control("catalog", true);
            if (catalog.get("indexSwitch") != null || index.equals(catalog.get("servingIndex"))) throw SpecialtyCatalogDao.inconsistent();
            var control = dao.control("index:" + index, true);
            if (!uuid.equals(control.getString("indexUuid")) || "serving".equals(control.get("state"))) throw SpecialtyCatalogDao.inconsistent();
            control.put("state", "retired");
            control.put("workerEpoch", Math.addExact(control.getLongValue("workerEpoch"), 1));
            control.remove("leaseUntil");
            dao.saveControl("index:" + index, control);
            return null;
        });
    }

    /** The explicit verified sequence is supplied only after parity and infrastructure acceptance. */
    public void activate(String index, long checked) throws IOException {
        SpecialtySearchEngine.physical(index);
        String uuid = es.generationId(index);
        String old = dao.transaction(() -> {
            JSONObject catalog = dao.control("catalog", true);
            JSONObject target = dao.control("index:" + index, true);
            if (!uuid.equals(target.getString("indexUuid"))) throw SpecialtyCatalogDao.inconsistent();
            String prior = catalog.getString("servingIndex");
            JSONObject pending = catalog.getJSONObject("indexSwitch");
            if (pending != null) {
                if (!index.equals(pending.getString("target")) || checked != pending.getLongValue("seq")) throw SpecialtyCatalogDao.inconsistent();
                return pending.getString("prior");
            }
            if (catalog.getLongValue("confirmedSeq") != checked || target.getLongValue("appliedSeq") != checked ||
                    !target.getBooleanValue("baselineReady") || target.get("applyingSeq") != null ||
                    !List.of("building", "serving").contains(target.getString("state"))) throw SpecialtyCatalogDao.inconsistent();
            if (prior != null && !prior.equals(index) && !"serving".equals(dao.control("index:" + prior, true).get("state")))
                throw SpecialtyCatalogDao.inconsistent();
            catalog.put("indexSwitch", JSONObject.of("target", index, "prior", prior, "seq", checked));
            dao.saveControl("catalog", catalog);
            return prior;
        });
        String actual = alias();
        if (!index.equals(actual)) {
            if (!Objects.equals(old, actual)) throw SpecialtyCatalogDao.inconsistent();
            es.switchAlias(old, index);
        }
        if (!index.equals(alias())) throw SpecialtyCatalogDao.inconsistent();
        dao.transaction(() -> {
            JSONObject catalog = dao.control("catalog", true);
            JSONObject intent = catalog.getJSONObject("indexSwitch");
            if (intent == null) {
                if (index.equals(catalog.getString("servingIndex"))) return null;
                throw SpecialtyCatalogDao.inconsistent();
            }
            if (!index.equals(intent.getString("target")) || checked != intent.getLongValue("seq")) throw SpecialtyCatalogDao.inconsistent();
            var target = dao.control("index:" + index, true);
            if (target.getLongValue("appliedSeq") < checked) throw SpecialtyCatalogDao.inconsistent();
            if (old != null && !old.equals(index)) {
                var former = dao.control("index:" + old, true);
                former.put("state", "building");
                dao.saveControl("index:" + old, former);
            }
            target.put("state", "serving");
            dao.saveControl("index:" + index, target);
            catalog.put("servingIndex", index);
            catalog.remove("indexSwitch");
            dao.saveControl("catalog", catalog);
            return null;
        });
    }
}
