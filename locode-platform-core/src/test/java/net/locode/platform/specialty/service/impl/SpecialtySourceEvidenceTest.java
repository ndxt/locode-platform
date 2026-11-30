package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.po.SpecialtyOperation;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;

import java.io.InputStream;
import java.nio.file.Path;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.function.Supplier;

class SpecialtySourceEvidenceTest {
    private static final String LEGACY_HASH = "2c0c27303ea0d772946f93a30112f80f9a9853ad8eabcfb899fd87d82e6902de";
    private static final SpecialtyActor PUBLISHER = new SpecialtyActor("maintainer", List.of("publisher"), "web");
    private JSONObject entry;
    private JSONArray sources;
    private JSONObject link;
    private JSONObject card;
    private String expectedHash;

    @BeforeEach void load() throws Exception {
        try (InputStream input = getClass().getResourceAsStream("/specialty/approval.json")) {
            JSONObject fixture = JSON.parseObject(input.readAllBytes());
            entry = fixture.getJSONObject("entry");
            sources = fixture.getJSONArray("sources");
            link = entry.getJSONArray("sourceRefs").getJSONObject(0);
            card = sources.getJSONObject(0);
            expectedHash = fixture.getString("expectedHash");
        }
    }

    private JSONObject normalize() {
        return SpecialtyContent.normalize(entry, sources);
    }

    private void useGovernmentCard(String kind) {
        link.remove("contentHash");
        card.putAll(JSONObject.of("sourceKind", kind, "issuer", "示例机关", "publishedOn", "2026-02-01",
                "officialUrl", "https://example.gov.cn/doc/42", "documentNumberStatus", "unnumbered"));
    }

    @ParameterizedTest @ValueSource(strings = {"policy", "legislation"})
    void allowsVerifiableUnnumberedDocuments(String kind) {
        useGovernmentCard(kind);
        JSONObject approved = normalize();
        Assertions.assertEquals(card, approved.getJSONArray("sources").getJSONObject(0));
        Assertions.assertFalse(card.containsKey("documentNumber"));
        for (String required : List.of("issuer", "publishedOn", "officialUrl", "title", "anchors")) {
            Object old = card.remove(required);
            Assertions.assertThrows(ObjectException.class, this::normalize, required);
            card.put(required, old);
        }
        for (String invalid : List.of("file:///tmp/a", "/doc/42", "https://operator@example.gov.cn/a", "https://")) {
            card.put("officialUrl", invalid);
            Assertions.assertThrows(ObjectException.class, this::normalize, invalid);
        }
    }

    @Test void rejectsAmbiguousDocumentIdentityAndPreservesNumberedStandards() {
        useGovernmentCard("policy");
        card.put("documentNumberStatus", "unknown");
        Assertions.assertThrows(ObjectException.class, this::normalize);
        card.put("documentNumberStatus", "unnumbered");
        card.put("documentNumber", "示例〔2026〕1号");
        Assertions.assertThrows(ObjectException.class, this::normalize);
        card.remove("documentNumber");
        for (String kind : List.of("standard", "project-experience", "synthetic-example")) {
            card.put("sourceKind", kind);
            Assertions.assertThrows(ObjectException.class, this::normalize, kind);
        }
        card.put("sourceKind", "standard");
        card.remove("documentNumberStatus");
        Assertions.assertThrows(ObjectException.class, this::normalize);
        for (String invalid : List.of("", "   ", "无文号", "无编号", "未知", " N/A ", "Unknown", "-")) {
            card.put("documentNumber", invalid);
            Assertions.assertThrows(ObjectException.class, this::normalize, invalid);
        }
        card.put("documentNumber", "GB/T 12345-2026");
        Assertions.assertEquals("GB/T 12345-2026", normalize().getJSONArray("sources").getJSONObject(0).get("documentNumber"));
    }

    @Test void validatesEachEvidenceFieldAndResolvesEveryPointer() {
        Assertions.assertEquals(expectedHash, normalize().get("contentHash"));
        for (String key : List.of("supports", "claim", "role", "subjects", "validity")) {
            Object old = link.remove(key);
            Assertions.assertThrows(ObjectException.class, this::normalize, key);
            link.put(key, old);
        }
        link.put("supports", JSONArray.of("", "/details/cases/2/expect"));
        for (String role : List.of("primary", "transition", "context")) {
            link.put("role", role);
            normalize();
        }
        link.put("role", "implied");
        Assertions.assertThrows(ObjectException.class, this::normalize);
        link.put("role", "primary");
        for (Object invalid : List.of("summary", new JSONArray(), JSONArray.of("/details/cases/03"), JSONArray.of(1),
                JSONArray.of("/details/cases/3"), JSONArray.of("/unknown"), JSONArray.of("/title~3"))) {
            link.put("supports", invalid);
            Assertions.assertThrows(ObjectException.class, this::normalize, invalid.toString());
        }
        link.put("supports", JSONArray.of(""));
        link.put("claim", "  ");
        Assertions.assertThrows(ObjectException.class, this::normalize);
        link.put("claim", "核对金额阈值");
        for (Object bad : List.of("对象", new JSONArray(), JSONArray.of("  "), JSONArray.of(1))) {
            link.put("subjects", bad);
            Assertions.assertThrows(ObjectException.class, this::normalize);
        }
    }

    @Test void keepsCitationDatesIndependentAndRequiresConsistentBounds() {
        for (JSONObject valid : List.of(JSONObject.of("mode", "unknown"),
                JSONObject.of("mode", "period", "from", "2026-02-01"),
                JSONObject.of("mode", "period", "from", "2026-02-01", "until", "2027-01-01"))) {
            link.put("validity", valid);
            JSONObject approved = normalize().getJSONObject("entry");
            Assertions.assertEquals(valid, approved.getJSONArray("sourceRefs").getJSONObject(0).get("validity"));
            Assertions.assertEquals("reference", approved.getJSONObject("applicability").getJSONObject("validity").get("mode"));
        }
        for (JSONObject invalid : List.of(JSONObject.of("mode", "unknown", "from", "2026-02-01"),
                JSONObject.of("mode", "reference", "until", "2027-01-01"), JSONObject.of("mode", "period"),
                JSONObject.of("mode", "period", "from", "2026-02-30"),
                JSONObject.of("mode", "period", "from", "2026-02-01", "until", "2026-02-01"))) {
            link.put("validity", invalid);
            Assertions.assertThrows(ObjectException.class, this::normalize);
        }
    }

    private void restoreHistoricalFixture() {
        link.keySet().retainAll(Set.of("ref", "anchor", "contentHash"));
        Assertions.assertEquals(LEGACY_HASH, SpecialtyContent.hash(entry));
    }

    @Test void aDraftSavedWithPreviousEvidenceCannotBePublishedUntilCorrected() {
        restoreHistoricalFixture();
        JSONObject draft = JSONObject.of("entry", entry, "sources", sources, "candidateId", "saved-draft",
                "revision", 1, "status", "draft", "contentHash", LEGACY_HASH);
        JSONObject state = JSONObject.of("candidates", JSONObject.of("saved-draft", draft));
        JSONObject member = JSONObject.of("candidateId", "saved-draft", "expectedRevision", 1, "contentHash", LEGACY_HASH);
        Assertions.assertThrows(ObjectException.class, () -> SpecialtyManagerImpl.prepareRelease(state, "release_publish", member, PUBLISHER));
        Assertions.assertThrows(ObjectException.class, () -> SpecialtyBatchPublication.prepare(state, JSONArray.of(member), PUBLISHER, new JSONArray()));
        Assertions.assertEquals(LEGACY_HASH, SpecialtyContent.hash(entry));
        Assertions.assertEquals("draft", draft.get("status"));
    }

    @Test void reusesOnlyTheExactPublishedSnapshotAndVerifiesSourceCards(@TempDir Path directory) {
        restoreHistoricalFixture();
        String ref = SpecialtyContent.ref(entry);
        var catalog = Mockito.mock(SpecialtyCatalogDao.class);
        Mockito.when(catalog.publicHeadHash(entry.getString("entryId"))).thenReturn(LEGACY_HASH);
        var archive = new SpecialtyPrivateArchive(directory);
        var submissions = new SpecialtySubmissionItems(archive, catalog);
        JSONObject item = JSONObject.of("itemId", "existing", "artifactRef", "application.md", "anchor", "section 1", "excerpt", "approved excerpt",
                "permission", "approved", "proposal", "reuse", "rationale", "same rule", "entry", entry, "sources", sources, "targetRef", ref, "baseHash", LEGACY_HASH);
        JSONObject pointer = submissions.freeze(JSONArray.of(item)).getJSONObject("existing");
        Assertions.assertEquals(entry, archive.load(pointer, SpecialtySubmissionItems.ITEM).get("entry"));
        card.put("title", "altered public source");
        Assertions.assertThrows(ObjectException.class, () -> submissions.freeze(JSONArray.of(item)));
        entry.put("summary", "altered conclusion");
        Assertions.assertThrows(ObjectException.class, () -> submissions.freeze(JSONArray.of(item)));
    }

    @Test void replaysTheOriginalConfirmedBatchReceiptWithoutRevalidatingOrIssuingAgain() {
        restoreHistoricalFixture();
        JSONArray items = JSONArray.of(JSONObject.of("candidateId", "historical", "expectedRevision", 1, "contentHash", LEGACY_HASH));
        String operationId = "legacy-release";
        String action = SpecialtyBatchPublication.ACTION;
        JSONObject request = JSONObject.of("operationId", operationId, "items", items);
        JSONObject result = JSONObject.of("releaseId", "r-legacy", "items", JSONArray.of(
                JSONObject.of("candidateId", "historical", "ref", SpecialtyContent.ref(entry), "contentHash", LEGACY_HASH)));
        JSONObject resultRef = JSONObject.of("fixture", "original-result");
        SpecialtyOperation row = new SpecialtyOperation();
        row.setActionCode(action);
        row.setActorCode(PUBLISHER.id());
        row.setChannelCode(PUBLISHER.channel());
        row.setStateCode("succeeded");
        row.setRequestHash(HexFormat.of().parseHex(SpecialtyContent.hash(JSONObject.of("action", action, "input", request,
                "actor", PUBLISHER.id(), "channel", PUBLISHER.channel()))));
        row.setResultJson(JSONObject.of("kind", "operationResult", "object", resultRef));
        var dao = Mockito.mock(SpecialtyCatalogDao.class);
        Mockito.when(dao.control("catalog", true)).thenReturn(JSONObject.of("archiveId", "old-archive"));
        Mockito.when(dao.operation(operationId)).thenReturn(row);
        Mockito.when(dao.transaction(Mockito.any())).thenAnswer(invocation -> invocation.<Supplier<?>>getArgument(0).get());
        var archive = Mockito.mock(SpecialtyPrivateArchive.class);
        Mockito.when(archive.load(resultRef, "result")).thenReturn(result);
        var manager = new SpecialtyManagerImpl(new SpecialtyRelationalManagerImpl(dao, null, archive, null));
        Assertions.assertEquals(result, manager.execute(action, request, PUBLISHER));
        Mockito.verify(dao, Mockito.never()).saveCandidate(Mockito.any());
        request.getJSONArray("items").getJSONObject(0).put("contentHash", expectedHash);
        Assertions.assertThrows(ObjectException.class, () -> manager.execute(action, request, PUBLISHER));
    }
}
