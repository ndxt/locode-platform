package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ForkJoinPool;
import java.util.stream.IntStream;

/** Synthetic initial population only. Git and private writes use the runtime implementations.
 * JDBC batch inserts keep fixture setup separate from measurements of the public API. */
final class SpecialtyScaleFixture {
    private final SpecialtyCatalogDao dao;
    private final SpecialtyCatalogGit git;
    private final SpecialtyPrivateArchive archive;
    private final JSONObject template;
    private final JSONObject evidence;
    static final String ACTOR = "scale-fixture";

    SpecialtyScaleFixture(SpecialtyCatalogDao dao, SpecialtyCatalogGit git, SpecialtyPrivateArchive archive) throws Exception {
        this.dao = dao;
        this.git = git;
        this.archive = archive;
        try (var in = getClass().getResourceAsStream("/specialty/approval.json")) {
            template = JSON.parseObject(in.readAllBytes());
        }
        evidence = JSONObject.of("locator","synthetic-scale-corpus","permission","synthetic public fixture","allowExternalAgent",true);
        evidence.put("sourceId","src-" + PublicationDigest.digest(evidence));
        archive.putEvidence(evidence);
    }

    static String id(int n) { return "scale.entry-" + n; }
    static String candidate(int n) {
        return UUID.nameUUIDFromBytes(id(n).getBytes(StandardCharsets.UTF_8)).toString();
    }

    JSONObject record(int n) {
        JSONObject entry = JSONObject.parseObject(template.getJSONObject("entry").toString());
        String id = id(n);
        String industry = "sector-" + n % 4, business = "service-" + (n % 5 == 0 ? n % 97 : n % 4);
        entry.put("entryId",id);
        entry.put("title","合成行政审批案例 " + n);
        if (n % 20 == 0) entry.put("bodyMarkdown",entry.getString("bodyMarkdown").repeat(8));
        entry.put("tags",JSONObject.of("industry",List.of(industry),"business",List.of(business)));
        entry.put("sourceRegion","江苏省/南京市");
        return JSONObject.of("ref",id + "@1.0.0","contentHash",PublicationDigest.digest(entry),"entry",entry,
                "sources",template.getJSONArray("sources"),"tagDefinitions",JSONArray.of(
                        JSONObject.of("dimension","industry","tagId",industry,"label","合成行业 " + industry,"aliases",new JSONArray()),
                        JSONObject.of("dimension","business","tagId",business,"label","合成业务 " + business,"aliases",new JSONArray())));
    }

    JSONObject createCommand(JSONObject record, String operationId) {
        return JSONObject.of("entry",record.get("entry"),"sources",record.get("sources"),"tagDefinitions",record.get("tagDefinitions"),
                "rationale","合成验收数据","evidence",JSONObject.of("sourceId",evidence.get("sourceId")),"operationId",operationId);
    }

    private String result(JSONObject result) {
        return JSONObject.of("kind","operationResult","object",archive.store("result",result)).toJSONString();
    }

    private static String key(String action, JSONObject input) {
        return PublicationDigest.digest(JSONObject.of("action",action,"input",input,"actor",ACTOR,"channel","mcp"));
    }

    private record Rows(Object[] head, Object[] candidate, Object[] created, Object[] published) {}

    void persistBatch(int first, int last, int seq, String parent) throws Exception {
        JSONArray records = new JSONArray(), changes = new JSONArray();
        String release = "r-scale-" + seq;
        for (int n = first; n <= last; n++) {
            JSONObject r = record(n);
            records.add(r);
            changes.add(JSONObject.of("itemNo",n-first+1,"operationId","scale-publish-" + n,
                    "action","publish","ref",r.get("ref"),"contentHash",r.get("contentHash")));
        }
        String commit = git.prepare(parent, release, records, System.currentTimeMillis());
        git.publish(parent, commit);
        String manifest = git.manifestHash(commit,SpecialtyCatalogGit.MANIFEST_PATH);
        List<Object[]> heads = new ArrayList<>(), candidates = new ArrayList<>(), operations = new ArrayList<>();
        var pool = new ForkJoinPool(6);
        List<Rows> planned;
        try {
            planned = pool.submit(() -> IntStream.range(0,records.size()).parallel().mapToObj(i -> {
                int n = first+i;
                JSONObject record = records.getJSONObject(i), entry = record.getJSONObject("entry");
                String cid = candidate(n), hash = record.getString("contentHash");
                String create = "scale-create-" + n, publish = "scale-publish-" + n;
                Object[] head = {id(n), seq, i + 1, hash};
                JSONObject draft = new JSONObject(record);
                draft.remove("ref");
                draft.putAll(JSONObject.of("authors",List.of(ACTOR),"candidateId",cid,"revision",1,"status","draft","baseRef",null,
                        "rationale","合成验收数据","evidence",evidence,"suggestions",new JSONArray(),"tagBaseline",new JSONObject()));
                String created = result(draft);
                JSONObject published = draft.clone();
                published.put("revision",2);
                published.put("status","published");
                published.put("directPublication",JSONObject.of("publisher",ACTOR,"revision",1,"contentHash",hash,"at","2026-01-01T00:00:00Z"));
                Object[] candidateRow = {cid,id(n),entry.get("title"),hash,evidence.getString("sourceId"),archive.store("candidate",published).toString()};
                Object[] createReceipt = {create,"candidate_create",key("candidate_create",createCommand(record,create)),null,cid,1,created};
                JSONObject pub = JSONObject.of("operationId",publish,"candidateId",cid,"expectedRevision",1,"contentHash",hash);
                Object[] publishReceipt = {publish,"release_publish",key("release_publish",pub),release,cid,null,
                        result(JSONObject.of("ref",record.getString("ref"),"contentHash",hash,"releaseId",release,"commit",commit))};
                return new Rows(head,candidateRow,createReceipt,publishReceipt);
            }).toList()).get();
        } finally {
            pool.shutdown();
        }
        for (Rows rows : planned) {
            heads.add(rows.head());
            candidates.add(rows.candidate());
            operations.add(rows.created());
            operations.add(rows.published());
        }
        dao.transaction(() -> {
            JSONObject state = dao.control("catalog",true);
            if (state.getLongValue("confirmedSeq") != seq-1) throw new IllegalStateException("fixture sequence");
            dao.sql().update("""
                    INSERT INTO F_SPECIALTY_RELEASE(RELEASE_ID,RELEASE_SEQ,STATE_CODE,REPO_KEY,GIT_ALGORITHM,PARENT_OID,
                    COMMIT_OID,MANIFEST_PATH,MANIFEST_HASH,ITEM_COUNT,CHANGESET_JSON,CHANGESET_HASH,CREATED_AT,CONFIRMED_AT)
                    VALUES(?,?,'confirmed','specialty','sha1',?,?,?,UNHEX(?),?,?,UNHEX(?),UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
                    """,release,seq,parent,commit,SpecialtyCatalogGit.MANIFEST_PATH,
                    manifest,records.size(),changes.toString(),PublicationDigest.digest(changes));
            dao.sql().batchUpdate("""
                    INSERT INTO F_SPECIALTY_ENTRY(ENTRY_ID,HEAD_VERSION,PUBLISH_SEQ,PUBLISH_ITEM_NO,CONTENT_HASH)
                    VALUES(?,'1.0.0',?,?,UNHEX(?))
                    """,heads);
            dao.sql().batchUpdate("""
                    INSERT INTO F_SPECIALTY_CANDIDATE(CANDIDATE_ID,REVISION_NO,STATUS_CODE,ENTRY_ID,VERSION_CODE,TITLE_TEXT,
                    CONTENT_HASH,EVIDENCE_ID,ALLOW_EXTERNAL_AGENT,SNAPSHOT_REF,UPDATED_AT)
                    VALUES(?,2,'published',?,'1.0.0',?,UNHEX(?),?,1,?,UTC_TIMESTAMP(3))
                    """,candidates);
            dao.sql().batchUpdate("""
                    INSERT INTO F_SPECIALTY_OPERATION(OPERATION_ID,ACTION_CODE,ACTOR_CODE,CHANNEL_CODE,REQUEST_HASH,STATE_CODE,RELEASE_ID,
                    CANDIDATE_ID,RESULT_REVISION,RESULT_JSON,CREATED_AT,FINISHED_AT)
                    VALUES(?,?,'scale-fixture','mcp',UNHEX(?),'succeeded',?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
                    """,operations);
            state.put("confirmedSeq",seq);
            state.put("confirmedReleaseId",release);
            dao.saveControl("catalog",state);
            return null;
        });
    }
}
