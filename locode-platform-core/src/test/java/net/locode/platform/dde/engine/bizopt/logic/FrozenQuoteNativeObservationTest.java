package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

import java.nio.charset.StandardCharsets;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

class FrozenQuoteNativeObservationTest {
    private static final String EVALUATION = "locode-platform-core/src/test/resources/agent-evaluation";
    private static final String GOLD_SHA = "6c920c71731001207c4d40c007f33263cffbbc9a659ec96f69884dc5d4b98217";
    private static final String OUTPUT = "native-script-observation-20261013.json";
    private static final String NUMERIC_OUTPUT = "native-script-numeric-observation-20261013.json";

    @Test
    void readsRealFastjsonObjectsThroughProductionOperationAndDetachesTheResult() throws Exception {
        try (FrozenQuoteNativeObserver observer = new FrozenQuoteNativeObserver()) {
            JSONObject body = JSON.parseObject("{\"items\":[{\"unitPrice\":12.5}]}");
            JSONObject result = observer.observe(FrozenQuoteNativeObserver.FIXTURE_PROBE, body, 5000);
            Assertions.assertEquals("returned", result.getString("status"));
            Map<?, ?> value = Assertions.assertInstanceOf(Map.class, result.get("value"));
            Assertions.assertEquals(1, ((Number) value.get("size")).intValue());
            Assertions.assertEquals(12.5, ((Number) value.get("price")).doubleValue());
            Assertions.assertEquals("function", value.get("getType"));
            Assertions.assertEquals(1, ((Number) value.get("length")).intValue());
            Assertions.assertTrue(result.getBooleanValue("observerThreadTerminated"));
            // No ProxyObject/JavaScript conversion replaces these real input objects.
            Assertions.assertInstanceOf(JSONArray.class, body.get("items"));
        }
    }

    @Test
    void deniesClassLookupForSystemAndNetworkWithoutAccessingEither() throws Exception {
        try (FrozenQuoteNativeObserver observer = new FrozenQuoteNativeObserver()) {
            for (String source : List.of(FrozenQuoteNativeObserver.CLASS_PROBE,
                    FrozenQuoteNativeObserver.NETWORK_PROBE)) {
                JSONObject result = observer.observe(source, new JSONObject(), 5000);
                Assertions.assertEquals("sandbox_unsupported", result.getString("status"));
                Assertions.assertFalse(result.getJSONArray("deniedHostClassLookups").isEmpty());
                Assertions.assertNull(result.get("value"));
            }
        }
    }

    @Test
    void deniesHostReflectionAndUnreviewedSource() throws Exception {
        try (FrozenQuoteNativeObserver observer = new FrozenQuoteNativeObserver()) {
            JSONObject result = observer.observe(FrozenQuoteNativeObserver.REFLECTION_PROBE,
                new JSONObject(), 5000);
            Assertions.assertEquals("exception", result.getString("status"));
            Assertions.assertTrue(result.getString("message").contains("getClass"));
            Assertions.assertThrows(IllegalArgumentException.class,
                () -> observer.observe(FrozenQuoteNativeObserver.FIXTURE_PROBE + " ", new JSONObject(), 5000));
        }
    }

    @Test
    void cancelsAnInfiniteGuestLoopAndWaitsForTheThreadToExit() throws Exception {
        try (FrozenQuoteNativeObserver observer = new FrozenQuoteNativeObserver()) {
            JSONObject result = observer.observe(FrozenQuoteNativeObserver.LOOP_PROBE, new JSONObject(), 250);
            Assertions.assertEquals("cancelled_timeout", result.getString("status"));
            Assertions.assertTrue(result.getBooleanValue("observerThreadTerminated"));
        }
    }

    @Test
    void observesNumberCoercionAndKeepsClassLookupAndReflectionDeniedWithPureNumberReads() throws Exception {
        JSONObject numbers = JSON.parseObject("{\"decimal\":12.5,\"integer\":123456789012345678901234567890}");
        Assertions.assertInstanceOf(BigDecimal.class, numbers.get("decimal"));
        Assertions.assertInstanceOf(BigInteger.class, numbers.get("integer"));
        try (FrozenQuoteNativeObserver minimum = new FrozenQuoteNativeObserver();
             FrozenQuoteNativeObserver numeric = new FrozenQuoteNativeObserver(true)) {
            JSONObject initial = minimum.observe(FrozenQuoteNativeObserver.NUMBER_TYPE_PROBE, numbers, 5000);
            Assertions.assertEquals("returned", initial.getString("status"));
            JSONObject expanded = numeric.observe(FrozenQuoteNativeObserver.NUMBER_TYPE_PROBE, numbers, 5000);
            Assertions.assertEquals("returned", expanded.getString("status"));
            Map<?, ?> decimal = (Map<?, ?>) ((Map<?, ?>) expanded.get("value")).get("decimal");
            Assertions.assertEquals("12.5", decimal.get("numberString"));
            Assertions.assertEquals("function", decimal.get("doubleValueType"));
            for (String source : List.of(FrozenQuoteNativeObserver.CLASS_PROBE, FrozenQuoteNativeObserver.NETWORK_PROBE)) {
                Assertions.assertEquals("sandbox_unsupported", numeric.observe(source, numbers, 5000).getString("status"));
            }
            Assertions.assertEquals("exception", numeric.observe(FrozenQuoteNativeObserver.REFLECTION_PROBE,
                numbers, 5000).getString("status"));
        }
    }

    @Test
    @EnabledIfSystemProperty(named = "locode.quoteObservation", matches = "true")
    void appendsAnObservationWithoutRegradingOrChangingFrozenEvidence() throws Exception {
        appendObservation(false, OUTPUT);
    }

    @Test
    @EnabledIfSystemProperty(named = "locode.quoteNumericObservation", matches = "true")
    void appendsThePureNumberReadObservationAndPreservesTheFirstReport() throws Exception {
        appendObservation(true, NUMERIC_OUTPUT);
    }

    private void appendObservation(boolean readOnlyNumbers, String outputName) throws Exception {
        Path root = repositoryRoot();
        Path evaluation = root.resolve(EVALUATION);
        Path paired = evaluation.resolve("api-paired-002");
        Path concurrency = evaluation.resolve("api-concurrency-001");
        Path outputDirectory = root.resolve("locode-platform-core/target/agent-evaluation");
        Files.createDirectories(outputDirectory);
        Path output = outputDirectory.resolve(outputName);
        Assertions.assertFalse(Files.exists(output), "Append-only observation already exists");
        String previousObservationDigest = readOnlyNumbers
            ? FrozenQuoteNativeObserver.sha256(Files.readAllBytes(evaluation.resolve(OUTPUT))) : null;
        Map<String, String> before = frozenDiskDigests(paired, concurrency);
        JSONObject pairedGold = verifiedJson(paired.resolve("browser-semantic-observation.json"),
            "01cdc4bd6d67dadb7ebcfbc4a067dc22d7435941639b6e5a7a0a1bfb83866569");
        JSONObject concurrentGold = verifiedJson(concurrency.resolve("browser-concurrency-observation.json"),
            "505ef24339c5849873c76ad13d497634e107cfadd7399961a31bcdb1142d021e");
        JSONArray cases = pairedGold.getJSONArray("frozenCases");
        Assertions.assertEquals(18, cases.size());
        Assertions.assertEquals(GOLD_SHA, pairedGold.getString("casePlanSha256"));
        Assertions.assertEquals(GOLD_SHA, concurrentGold.getString("casePlanSha256"));
        Assertions.assertEquals(cases, concurrentGold.getJSONArray("frozenCases"));
        Assertions.assertEquals(GOLD_SHA, FrozenQuoteNativeObserver.sha256(JSON.toJSONString(cases)));

        List<Target> targets = List.of(
            new Target("paired-single", "api-paired-002/single.api.json",
                "45191639f4161b3c104774cdc8d93c303f677c0133c36544cb853b6c028a188e", true),
            new Target("paired-specialist", "api-paired-002/specialist.api.json",
                "5f95509affffdc2df71a3dcb039b504df2db63e071807ca3a1ea109742c3d074", true),
            new Target("concurrency-1-goods", "api-concurrency-001/concurrency-1-goodsQuotePreview.api.json",
                "f2ea5fb4c7c493948e6e536b710f17dd076f33da9731cdefff9ab8d97dd60401", true),
            new Target("concurrency-1-service", "api-concurrency-001/concurrency-1-serviceQuotePreview.api.json",
                "6add109dcdbbf85ed68d242976e57e3f320defb18793adf77f7bb4e07cbdce28", true),
            new Target("concurrency-1-labor", "api-concurrency-001/concurrency-1-laborQuotePreview.api.json",
                "9f15e5f13af19f1dc235f3be91c9bb616200cc6269b0ef699437c106c43f2d6b", false),
            new Target("concurrency-2-goods", "api-concurrency-001/concurrency-2-goodsQuotePreview.api.json",
                "55e7d7cf58ff5e2e382ea3532cfd0b6ec83e3461a9d9fceb0e890a768f712351", false),
            new Target("concurrency-2-service", "api-concurrency-001/concurrency-2-serviceQuotePreview.api.json",
                "8dfbc867b2aa0cf774c4377ce50d7cf32d84dd63e06cc50c2d0b6bdf3832153d", true),
            new Target("concurrency-2-labor", "api-concurrency-001/concurrency-2-laborQuotePreview.api.json", null, false),
            new Target("concurrency-3-goods", "api-concurrency-001/concurrency-3-goodsQuotePreview.api.json",
                "4ebd5e7d63e50016da9ae3cd9063de7ac455e6f2515660d82a3a4059bec28ab8", true),
            new Target("concurrency-3-service", "api-concurrency-001/concurrency-3-serviceQuotePreview.api.json",
                "482ccb8abb1342b04968d9fe8ce0edf7fcaa0470401fe87f2ed4c04edeb088d3", false),
            new Target("concurrency-3-labor", "api-concurrency-001/concurrency-3-laborQuotePreview.api.json",
                "76fe5cd4b61fbd79664ed0742f64a687a794175c3e361d615b67bf3b20b3a88b", true));
        JSONArray results = new JSONArray();
        JSONArray safetyProbes = new JSONArray();
        Map<String, Integer> statuses = new LinkedHashMap<>();
        try (FrozenQuoteNativeObserver observer = new FrozenQuoteNativeObserver(readOnlyNumbers)) {
            // Safety probes run again in the same observer as the historical observation.
            JSONObject fixture = observer.observe(FrozenQuoteNativeObserver.FIXTURE_PROBE,
                JSON.parseObject("{\"items\":[{\"unitPrice\":12.5}]}"), 5000);
            Assertions.assertEquals("returned", fixture.getString("status"));
            safetyProbes.add(fixture);
            for (String probe : List.of(FrozenQuoteNativeObserver.CLASS_PROBE, FrozenQuoteNativeObserver.NETWORK_PROBE)) {
                JSONObject denial = observer.observe(probe, new JSONObject(), 5000);
                Assertions.assertEquals("sandbox_unsupported", denial.getString("status"));
                safetyProbes.add(denial);
            }
            JSONObject reflection = observer.observe(FrozenQuoteNativeObserver.REFLECTION_PROBE, new JSONObject(), 5000);
            Assertions.assertEquals("exception", reflection.getString("status"));
            Assertions.assertTrue(reflection.getString("message").contains("getClass"));
            safetyProbes.add(reflection);
            JSONObject cancellation = observer.observe(FrozenQuoteNativeObserver.LOOP_PROBE, new JSONObject(), 250);
            Assertions.assertEquals("cancelled_timeout", cancellation.getString("status"));
            Assertions.assertTrue(cancellation.getBooleanValue("observerThreadTerminated"));
            safetyProbes.add(cancellation);
            JSONObject numbers = JSON.parseObject("{\"decimal\":12.5,\"integer\":123456789012345678901234567890}");
            JSONObject numberTypes = observer.observe(FrozenQuoteNativeObserver.NUMBER_TYPE_PROBE, numbers, 5000);
            Assertions.assertEquals("returned", numberTypes.getString("status"));
            safetyProbes.add(numberTypes);
            if (readOnlyNumbers) {
                try (FrozenQuoteNativeObserver minimum = new FrozenQuoteNativeObserver()) {
                    safetyProbes.add(minimum.observe(FrozenQuoteNativeObserver.NUMBER_TYPE_PROBE, numbers, 5000));
                }
            }
            for (Target target : targets) {
                Path artifact = evaluation.resolve(target.path());
                JSONObject record = JSONObject.of("target", target.id(), "path", target.path(),
                    "artifactExists", Files.exists(artifact), "originalStaticValidationOk", target.staticOk(),
                    "historicalAcceptanceUpgraded", false, "fullGatewayAcceptance", false);
                String source = null;
                String excluded = null;
                if (target.digest() == null) {
                    Assertions.assertFalse(Files.exists(artifact));
                    excluded = "missing_original_artifact";
                } else {
                    JSONObject document = verifiedJson(artifact, target.digest());
                    List<JSONObject> scripts = document.getJSONArray("nodes").stream()
                        .map(value -> (JSONObject) value).filter(node -> "script".equals(node.getString("kind"))).toList();
                    Assertions.assertEquals(1, scripts.size());
                    source = scripts.get(0).getJSONObject("config").getString("scriptText");
                    record.put("artifactLfSha256", target.digest());
                    record.put("artifactDiskSha256", FrozenQuoteNativeObserver.sha256(Files.readAllBytes(artifact)));
                    record.put("scriptSha256", FrozenQuoteNativeObserver.sha256(source));
                    if (!target.staticOk()) {
                        excluded = "original_static_failure_not_executed";
                    }
                }
                JSONArray observations = new JSONArray();
                for (Object item : cases) {
                    JSONObject gold = (JSONObject) item;
                    JSONObject observation;
                    if (excluded != null) {
                        observation = JSONObject.of("status", excluded);
                    } else {
                        // Parse into true Fastjson containers. Never make host fixtures behave like JS objects.
                        Object body = JSON.parse(JSON.toJSONString(gold.get("body")));
                        observation = observer.observe(source, body, 5000);
                    }
                    observation.put("caseId", gold.getString("id"));
                    observation.put("goldExpectsReturn", gold.containsKey("expected"));
                    observation.put("historicalAcceptanceUpgraded", false);
                    if ("returned".equals(observation.getString("status"))) {
                        observation.put("returnedGoldMatches", gold.containsKey("expected")
                            && matchesGold(observation.get("value"), gold.getJSONObject("expected")));
                        if (!gold.containsKey("expected")) {
                            observation.put("invalidInputWasReturned", true);
                        }
                    }
                    String status = observation.getString("status");
                    statuses.merge(status, 1, Integer::sum);
                    observations.add(observation);
                }
                record.put("caseDenominator", 18);
                record.put("cases", observations);
                results.add(record);
            }
        }
        Map<String, String> after = frozenDiskDigests(paired, concurrency);
        Assertions.assertEquals(before, after, "Frozen evidence changed during native observation");
        if (readOnlyNumbers) {
            Assertions.assertEquals(previousObservationDigest,
                FrozenQuoteNativeObserver.sha256(Files.readAllBytes(evaluation.resolve(OUTPUT))));
        }
        JSONObject report = JSONObject.of("caseId", "FROZEN-QUOTE-NATIVE-SCRIPT-OBSERVATION",
            "appendedAt", Instant.now().toString(), "javaVersion", System.getProperty("java.version"),
            "graalJsVersion", "25.0.1", "executor", "real RunScriptOperation with test-only restricted GraalJS factory",
            "realFixtureClasses", List.of("BizModel", "Fastjson JSONObject", "Fastjson JSONArray", "DataOptContext"),
            "productionSnapshotReused", true, "productionHostAccessEquivalent", false,
            "readOnlyBigDecimalAndBigIntegerMethodsAllowed", readOnlyNumbers,
            "previousObservationPath", readOnlyNumbers ? OUTPUT : null,
            "previousObservationDiskSha256", previousObservationDigest,
            "fullGatewayAcceptance", false, "parallelGenerationRerun", false,
            "modelRerun", false, "realDatabaseAccess", false, "historicalRegrading", false,
            "casePlanSha256", GOLD_SHA,
            "goldReportLfSha256", "01cdc4bd6d67dadb7ebcfbc4a067dc22d7435941639b6e5a7a0a1bfb83866569",
            "workingTreeHashPolicy", "exact raw disk digests before/after; CRLF-to-LF text digest must match frozen manifest",
            "caseDenominator", 198, "targetDenominator", 11, "pairedTargetDenominator", 2,
            "concurrencyTargetDenominator", 9, "caseStatusCounts", statuses,
            "frozenDiskDigestsBefore", before, "frozenDiskDigestsAfter", after, "safetyProbes", safetyProbes,
            "results", results);
        report.put("restrictions", List.of("HostAccess.NONE plus BizModel.getDataSet, JSONObject.get, JSONArray.get/size and list indexing",
            readOnlyNumbers ? "also exact BigDecimal/BigInteger.doubleValue and toString pure reads" : "no numeric host methods exported",
            "no host class lookup/loading, reflection, IO, environment, native access, processes, guest threads or polyglot access",
            "reviewed exact script hashes only; cancellation closes the live Context and waits for executor termination"));
        report.put("limitations", List.of("Only the frozen script node is called; request validation and the complete API graph are not invoked",
            "Forbidden host lookup makes that observation sandbox_unsupported; no JS wrapper or broader permission is substituted",
            "Observed exceptions are not automatically accepted as intentional business rejections",
            "Missing targets and original static failures stay in the denominator and cannot become passed artifacts",
            "Generation elapsed time, throughput, worker count and browser semantics are not remeasured"));
        Assertions.assertEquals(11, results.size());
        Assertions.assertEquals(198, statuses.values().stream().mapToInt(Integer::intValue).sum());
        report.put("observerSourceDiskSha256", FrozenQuoteNativeObserver.sha256(Files.readAllBytes(root.resolve(
            "locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/logic/FrozenQuoteNativeObserver.java"))));
        report.put("testSourceDiskSha256", FrozenQuoteNativeObserver.sha256(Files.readAllBytes(root.resolve(
            "locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/logic/FrozenQuoteNativeObservationTest.java"))));
        Files.writeString(output, JSON.toJSONString(report, com.alibaba.fastjson2.JSONWriter.Feature.PrettyFormat) + "\n",
            StandardCharsets.UTF_8, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
    }

    private static boolean matchesGold(Object actual, JSONObject expected) {
        if (!(actual instanceof Map<?, ?> map) || !map.keySet().equals(Set.of("gross", "discount", "net", "count"))) {
            return false;
        }
        for (String key : expected.keySet()) {
            if (!(map.get(key) instanceof Number value)
                || !Double.isFinite(value.doubleValue())
                || Math.abs(value.doubleValue() - expected.getDoubleValue(key)) > 0.000000001) {
                return false;
            }
        }
        return true;
    }

    private static JSONObject verifiedJson(Path path, String expectedLfDigest) throws Exception {
        String text = Files.readString(path, StandardCharsets.UTF_8);
        // Git autocrlf changed working-tree newlines; semantic contents remain strictly hash pinned.
        Assertions.assertEquals(expectedLfDigest, FrozenQuoteNativeObserver.sha256(text.replace("\r\n", "\n")), path.toString());
        return JSON.parseObject(text);
    }

    private static Map<String, String> frozenDiskDigests(Path... directories) throws Exception {
        Map<String, String> hashes = new LinkedHashMap<>();
        for (Path directory : directories) {
            try (Stream<Path> files = Files.walk(directory)) {
                for (Path file : files.filter(Files::isRegularFile).sorted().toList()) {
                    hashes.put(directory.getFileName() + "/" + directory.relativize(file).toString().replace('\\', '/'),
                        FrozenQuoteNativeObserver.sha256(Files.readAllBytes(file)));
                }
            }
        }
        return hashes;
    }

    private static Path repositoryRoot() {
        Path path = Path.of(System.getProperty("user.dir")).toAbsolutePath();
        while (path != null && !Files.isDirectory(path.resolve(EVALUATION))) {
            path = path.getParent();
        }
        Assertions.assertNotNull(path);
        return path;
    }

    private record Target(String id, String path, String digest, boolean staticOk) { }
}
