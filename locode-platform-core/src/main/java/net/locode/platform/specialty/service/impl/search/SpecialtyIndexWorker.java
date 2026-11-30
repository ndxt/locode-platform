package net.locode.platform.specialty.service.impl.search;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import jakarta.annotation.PreDestroy;

import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dao.SpecialtyIndexDao;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

@Service
public class SpecialtyIndexWorker {
    private static final Logger logger = LoggerFactory.getLogger(SpecialtyIndexWorker.class);
    private static final String INDEX_KEY = "index:";
    private static final int BATCH_SIZE = 200;
    private static final long LEASE_MS = 180_000;

    private final SpecialtyCatalogDao dao;
    private final SpecialtyIndexDao indexes;
    private final SpecialtyCatalogGit git;
    private final SpecialtySearchEngine es;
    private final SpecialtySearchManagerImpl search;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread worker = new Thread(r, "specialty-index");
        worker.setDaemon(true);
        return worker;
    });
    private final AtomicBoolean running = new AtomicBoolean();
    private record Lease(String index, String uuid, long epoch, long seq, boolean baseline, String after) { }

    public SpecialtyIndexWorker(SpecialtyCatalogDao dao, SpecialtyCatalogGit git, SpecialtySearchEngine es, SpecialtySearchManagerImpl search, SpecialtyIndexDao indexes) {
        this.dao = dao;
        this.git = git;
        this.es = es;
        this.search = search;
        this.indexes = indexes;
    }

    private static boolean leased(JSONObject state, long now) {
        String end = state.getString("leaseUntil");
        return end != null && Instant.parse(end).toEpochMilli() > now;
    }

    private static void renew(JSONObject state, long now) {
        state.put("leaseUntil", Instant.ofEpochMilli(now + LEASE_MS).toString());
        state.put("updatedAt", Instant.ofEpochMilli(now).toString());
    }

    /** Deployment action only. Rebuilds never reuse an existing, possibly unrelated physical index. */
    public void createGeneration(String index, int shards, int replicas) throws IOException {
        SpecialtySearchEngine.physical(index);
        long baseline = dao.control("catalog", false).getLongValue("confirmedSeq");
        es.create(index, shards, replicas);
        bindEmpty(index, es.generationId(index), baseline);
    }

    /** Recovery after ES accepted create but the registration response was lost. Operator must supply the observed UUID. */
    public void adoptEmpty(String index, String expectedUuid) throws IOException {
        SpecialtySearchEngine.physical(index);
        if (!expectedUuid.equals(es.generationId(index))) throw new IOException("index UUID mismatch");
        es.refresh(index);
        JSONObject count = es.request("GET", "/" + index + "/_count", null);
        SpecialtySearchEngine.complete(count);
        if (count.getLongValue("count") != 0) throw new IOException("generation is not empty");
        bindEmpty(index, expectedUuid, dao.control("catalog", false).getLongValue("confirmedSeq"));
    }

    private void bindEmpty(String index, String uuid, long baseline) {
        JSONObject control = JSONObject.of("schemaVersion", SpecialtyCatalogDao.INDEX_SCHEMA_VERSION,
                "state", "building", "baselineSeq", baseline, "appliedSeq", 0, "workerEpoch", 0,
                "baselineReady", false, "indexUuid", uuid, "updatedAt", Instant.ofEpochMilli(dao.databaseTime()).toString());
        indexes.insertControl(INDEX_KEY + index, control);
    }

    /** Scheduled only against generations explicitly registered by deployment. */
    @Scheduled(fixedDelayString = "${locode.specialty.index-poll-ms:1000}", initialDelay = 5000)
    public void poll() {
        if (!running.compareAndSet(false, true)) return;
        executor.execute(() -> {
            try { advanceGenerations(); }
            catch (RuntimeException failure) { logger.warn("Specialty index polling failed ({})", failure.getClass().getSimpleName()); }
            finally { running.set(false); }
        });
    }

    @PreDestroy
    public void stop() {
        executor.shutdownNow();
    }

    private void advanceGenerations() {
        for (String key : indexes.generationKeys()) {
            String index = key.substring(INDEX_KEY.length());
            try {
                for (int round = 0; round < 25 && advance(index); round++) { /* bound catch-up per generation */ }
            } catch (Exception failure) {
                // A failed batch retains applyingSeq. A subsequent worker replays the immutable commit.
                logger.warn("Specialty index {} cannot advance ({})", index, failure.getClass().getSimpleName());
            }
        }
    }

    public boolean advance(String index) throws IOException {
        SpecialtySearchEngine.physical(index);
        JSONObject position = dao.control(INDEX_KEY + index, false);
        if ("serving".equals(position.get("state")) && position.get("applyingSeq") == null
                && position.getLongValue("appliedSeq") < dao.control("catalog", false).getLongValue("confirmedSeq")) {
            search.pinBeforeUpdate(index);
        }
        Lease lease = dao.transaction(() -> {
            JSONObject control = dao.control(INDEX_KEY + index, true);
            String state = control.getString("state");
            long now = dao.databaseTime();
            if (!Set.of("building", "serving").contains(state) || leased(control, now)) return null;
            boolean baseline = "building".equals(state) && !control.getBooleanValue("baselineReady");
            long seq = baseline ? control.getLongValue("baselineSeq") : control.getLongValue("appliedSeq") + 1;
            if (!baseline && seq > dao.control("catalog", false).getLongValue("confirmedSeq")) return null;
            long epoch = Math.addExact(control.getLongValue("workerEpoch"), 1);
            control.put("workerEpoch", epoch);
            if (!baseline) control.put("applyingSeq", seq);
            renew(control, now);
            dao.saveControl(INDEX_KEY + index, control);
            return new Lease(index, control.getString("indexUuid"), epoch, seq, baseline, control.getString("baselineAfter"));
        });
        if (lease == null) return false;
        try {
            if (!lease.uuid().equals(es.generationId(index))) throw new IOException("index UUID mismatch");
            write(lease);
            es.refresh(index);
            if (!lease.uuid().equals(es.generationId(index))) throw new IOException("index UUID mismatch");
            mutate(lease, c -> {
                c.put("appliedSeq", lease.seq());
                c.put("baselineReady", true);
                c.remove("applyingSeq");
                c.remove("leaseUntil");
                c.remove("baselineAfter");
                c.remove("lastError");
            });
            return true;
        } catch (UncheckedIOException wrapped) {
            markFailedAttempt(lease);
            throw wrapped.getCause();
        } catch (IOException | RuntimeException failure) {
            markFailedAttempt(lease);
            throw failure;
        }
    }

    private void markFailedAttempt(Lease lease) {
        try {
            mutate(lease, c -> {
                c.remove("leaseUntil");
                c.put("lastError", "projection_failed");
            });
        } catch (RuntimeException lostLease) {
            logger.warn("Specialty index {} failed outside its worker lease", lease.index());
        }
    }

    private void mutate(Lease lease, Consumer<JSONObject> update) {
        dao.transaction(() -> {
            JSONObject c = dao.control(INDEX_KEY + lease.index(), true);
            long now = dao.databaseTime();
            if (!lease.uuid().equals(c.getString("indexUuid")) || c.getLongValue("workerEpoch") != lease.epoch() || !leased(c, now) ||
                    (!lease.baseline() && !Long.valueOf(lease.seq()).equals(c.getLong("applyingSeq")))) throw SpecialtyCatalogDao.inconsistent();
            renew(c, now);
            update.accept(c);
            dao.saveControl(INDEX_KEY + lease.index(), c);
            return null;
        });
    }

    private void write(Lease lease) throws IOException {
        String commit = dao.commit(lease.seq());
        if (commit == null) return;
        Writer writer = new Writer(lease, commit);
        if (lease.baseline()) {
            git.forEachEntryId(commit, writer::add);
            if (writer.skipping) throw SpecialtyCatalogDao.inconsistent();
        } else {
            var release = indexes.batch(lease.seq());
            JSONArray changes = release.changes();
            if (!PublicationDigest.digest(changes).equalsIgnoreCase(release.changesHash()) ||
                    !git.manifestHash(release.manifestCommit(), release.manifestPath()).equalsIgnoreCase(release.manifestHash())) {
                throw SpecialtyCatalogDao.inconsistent();
            }
            Set<String> direct = new LinkedHashSet<>();
            Set<String> changed = new LinkedHashSet<>();
            Set<String> checked = new LinkedHashSet<>();
            String previous = dao.commit(lease.seq() - 1);
            for (JSONObject item : changes.toList(JSONObject.class)) {
                String ref = item.getString("ref");
                String id = ref.substring(0, ref.indexOf('@'));
                if (!direct.add(id)) throw SpecialtyCatalogDao.inconsistent();
                JSONObject record = writer.add(id, item);
                if (record != null && previous != null) {
                    // Only a published entry can change definitions for the tags it cites.
                    for (JSONObject tag : record.getJSONArray("tagDefinitions").toList(JSONObject.class)) {
                        String dimension = tag.getString("dimension"), tagId = tag.getString("tagId");
                        String key = SpecialtySearchProjection.tagKey(dimension, tagId);
                        if (checked.add(key) && !Objects.equals(git.tag(previous, dimension, tagId), tag)) changed.add(key);
                    }
                }
            }
            List<String> keys = new ArrayList<>(changed);
            for (int i = 0; i < keys.size(); i += 1024) {
                es.visitTagMembers(lease.index(), Set.copyOf(keys.subList(i, Math.min(i + 1024, keys.size()))), id -> {
                    if (!direct.contains(id)) writer.add(id);
                });
            }
        }
        writer.flush();
    }

    private final class Writer {
        private final Lease lease;
        private final String commit;
        private final Map<String, JSONObject> docs = new LinkedHashMap<>();
        private final Map<String, Long> seqs = new LinkedHashMap<>(128, .75f, true) {
            @Override protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) { return size() > 4096; }
        };
        private String last;
        private boolean skipping;
        private int bufferedBytes;
        private long renewedAt = System.nanoTime();

        Writer(Lease lease, String commit) {
            this.lease = lease;
            this.commit = commit;
            skipping = lease.baseline() && lease.after() != null;
        }

        void add(String id) { add(id, null); }

        JSONObject add(String id, JSONObject change) {
            try {
                if (Thread.currentThread().isInterrupted()) throw new IOException("worker stopped");
                if (System.nanoTime() - renewedAt > 30_000_000_000L) {
                    mutate(lease, c -> {});
                    renewedAt = System.nanoTime();
                }
                if (skipping) {
                    if (id.equals(lease.after())) skipping = false;
                    return null;
                }
                JSONObject record = git.currentRecord(commit, id);
                if (change != null) {
                    if ("withdraw".equals(change.get("action"))) {
                        if (record != null) throw SpecialtyCatalogDao.inconsistent();
                    } else if (!"publish".equals(change.get("action")) || record == null ||
                            !Objects.equals(change.get("ref"), record.get("ref")) ||
                            !Objects.equals(change.get("contentHash"), record.get("contentHash"))) {
                        throw SpecialtyCatalogDao.inconsistent();
                    }
                }
                JSONObject document = null;
                if (record != null) {
                    long published = seqs.computeIfAbsent(record.getString("releaseId"), indexes::releaseSequence);
                    if (published > lease.seq()) throw SpecialtyCatalogDao.inconsistent();
                    document = SpecialtySearchProjection.project(record, published);
                    bufferedBytes += document.toJSONString().length();
                } else if (lease.baseline()) {
                    throw SpecialtyCatalogDao.inconsistent();
                }
                docs.put(id, document);
                last = id;
                if (docs.size() >= BATCH_SIZE || bufferedBytes >= 2_000_000) flush();
                return record;
            } catch (IOException failure) {
                throw new UncheckedIOException(failure);
            }
        }

        void flush() throws IOException {
            if (docs.isEmpty()) return;
            // Hold the generation's lease row across the external write. A suspended worker cannot
            // overwrite a later release after the ES delete-version retention window has elapsed.
            mutate(lease, c -> {
                try {
                    es.bulk(lease.index(), lease.seq(), docs);
                } catch (IOException failure) {
                    throw new UncheckedIOException(failure);
                }
                if (lease.baseline()) c.put("baselineAfter", last);
            });
            docs.clear();
            bufferedBytes = 0;
            renewedAt = System.nanoTime();
        }
    }
}
