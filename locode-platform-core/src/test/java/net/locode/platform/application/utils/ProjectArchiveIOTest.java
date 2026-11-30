package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Consumer;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

class ProjectArchiveIOTest {
    @TempDir Path temporary;

    @ParameterizedTest
    @ValueSource(strings = {"full-package", "partial-package"})
    void ontologyDraftUsesOnlyItsDocumentIdVersionZeroFile(String fixtureName) throws Exception {
        ProjectArchivePackage source = fixture(fixtureName);
        String path = ".locode/ontology/doc-ontology/info_0.json";
        for (ProjectArchivePackage archive : java.util.List.of(source, ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(source)),
                ProjectArchiveIO.readTree(ProjectArchiveIO.treeFiles(source)))) {
            var draft = ProjectArchiveIO.decodeDefinitions(archive).stream().filter(value -> "doc-ontology".equals(value.sourceKey().getString("docId"))).findFirst().orElseThrow();
            Assertions.assertEquals("CURRENT", draft.state()); Assertions.assertEquals("0", draft.version());
            Assertions.assertEquals("document", draft.objectKey().getString("kind"));
            JSONObject info = JSONObject.parseObject(new String(archive.files().get(path), StandardCharsets.UTF_8));
            Assertions.assertEquals(info.get("docContent"), JSONObject.parseObject(draft.body().getString("docContent")));
            Assertions.assertFalse(info.containsKey("dependencyEvidence"));
            Assertions.assertTrue(archive.files().keySet().stream().noneMatch(name -> name.contains("/dependency_")));
        }
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, manifest -> manifest.put("snapshotType", "RELEASE"))));
        for (String field : java.util.List.of("state", "version")) Assertions.assertThrows(ObjectException.class, () ->
                ProjectArchiveIO.prepare(mutate(source, manifest -> nativeObject(manifest, "document", "docId", "doc-ontology", false)
                        .getJSONArray("definitions").getJSONObject(0).put(field, "state".equals(field) ? "DRAFT" : "1"))));
    }

    @Test
    void ontologyPairKeepsJsonObjectsAndNativeDependenciesAcrossGitAndZip() throws Exception {
        ProjectArchivePackage source = fixture("release-package");
        String path = ".locode/ontology/ontology-project/info_1.json";
        String dependencyPath = ".locode/ontology/ontology-project/dependency_1.json";
        JSONObject body = JSONObject.parseObject(new String(source.files().get(path), StandardCharsets.UTF_8));
        JSONObject definition = body.getJSONObject("definitionJson");
        definition.put("notes", "中文\r\nline two");
        definition.put("extension", JSONObject.of("nullable", null, "ordered", JSONArray.of(3, 1, 2)));
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put(path, ProjectArchiveSupport.canonicalBytes(body));
        JSONArray dependencies = JSONArray.of(ontologyDependency());
        files.put(dependencyPath, ProjectArchiveSupport.canonicalBytes(dependencies));
        ProjectArchivePackage archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files));
        for (ProjectArchivePackage read : java.util.List.of(ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive)),
                ProjectArchiveIO.readTree(ProjectArchiveIO.treeFiles(archive)))) {
            JSONObject actual = ProjectArchiveIO.decodeDefinitions(read).stream()
                    .filter(value -> "ontology".equals(value.objectKey().getString("kind")))
                    .findFirst().orElseThrow().body();
            Assertions.assertInstanceOf(JSONObject.class, actual.get("definitionJson"));
            Assertions.assertEquals(definition, actual.get("definitionJson"));
            Assertions.assertEquals(dependencies, actual.getJSONArray("dependencyEvidence"));
            JSONObject info = JSONObject.parseObject(new String(read.files().get(path), StandardCharsets.UTF_8));
            Assertions.assertFalse(info.containsKey("dependencyEvidence"));
            Assertions.assertInstanceOf(JSONObject.class, info.get("definitionJson"));
            Assertions.assertEquals(dependencies, JSONArray.parseArray(new String(read.files().get(dependencyPath), StandardCharsets.UTF_8)));
        }
        body.put("definitionJson", definition.toJSONString());
        files.put(path, ProjectArchiveSupport.canonicalBytes(body));
        Assertions.assertThrows(ObjectException.class,
                () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
    }

    @Test
    void ontologyDependencyCompanionIsRequiredEvenWhenItsListIsEmpty() throws Exception {
        ProjectArchivePackage source = fixture("release-package");
        String dependencyPath = ".locode/ontology/ontology-project/dependency_1.json";
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put(dependencyPath, ProjectArchiveSupport.canonicalBytes(new JSONArray()));
        ProjectArchivePackage empty = ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files));
        Assertions.assertEquals(new JSONArray(), ProjectArchiveIO.decodeDefinitions(empty).stream()
                .filter(value -> "ontology".equals(value.objectKey().getString("kind"))).findFirst().orElseThrow().body().getJSONArray("dependencyEvidence"));
        for (String role : java.util.List.of("BODY", "DEPENDENCIES")) {
            JSONObject manifest = empty.manifest();
            JSONArray locations = nativeObject(manifest, "ontology", "ontologyId", "ontology-project", false)
                    .getJSONArray("definitions").getJSONObject(0).getJSONArray("locations");
            String removed = locations.stream().map(value -> (JSONObject) value).filter(value -> role.equals(value.getString("role")))
                    .findFirst().orElseThrow().getString("path");
            locations.removeIf(value -> role.equals(((JSONObject) value).getString("role")));
            manifest.getJSONArray("files").removeIf(value -> removed.equals(((JSONObject) value).getString("path")));
            Map<String, byte[]> incomplete = new LinkedHashMap<>(empty.files()); incomplete.remove(removed);
            Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, incomplete)), role);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"ontologyId", "version", "fromType", "fromId", "toType", "toId", "dependencyKind"})
    void ontologyDependencyRowsRequireTheirWholeNativeKey(String field) throws Exception {
        ProjectArchivePackage source = fixture("release-package"); JSONObject dependency = ontologyDependency(); dependency.remove(field);
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put(".locode/ontology/ontology-project/dependency_1.json", ProjectArchiveSupport.canonicalBytes(JSONArray.of(dependency)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
    }

    @Test
    void ontologyCompanionsRejectWrongOwnershipVersionsDuplicateRowsAndEmbeddedEvidence() throws Exception {
        ProjectArchivePackage source = fixture("release-package");
        String infoPath = ".locode/ontology/ontology-project/info_1.json", dependencyPath = ".locode/ontology/ontology-project/dependency_1.json";
        for (String field : java.util.List.of("ontologyId", "version")) {
            Object incorrect = "version".equals(field) ? 2 : "another-ontology";
            Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(changeJson(source, infoPath, body -> body.put(field, incorrect))));
            JSONObject dependency = ontologyDependency(); dependency.put(field, incorrect);
            Map<String, byte[]> files = new LinkedHashMap<>(source.files());
            files.put(dependencyPath, ProjectArchiveSupport.canonicalBytes(JSONArray.of(dependency)));
            Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
        }
        Map<String, byte[]> duplicates = new LinkedHashMap<>(source.files());
        duplicates.put(dependencyPath, ProjectArchiveSupport.canonicalBytes(JSONArray.of(ontologyDependency(), ontologyDependency())));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), duplicates)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(changeJson(source, infoPath,
                body -> body.put("dependencyEvidence", new JSONArray()))));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "null", "[null]", "[42]"})
    void ontologyDependencyCompanionMustBeAnArrayOfObjects(String content) throws Exception {
        ProjectArchivePackage source = fixture("release-package"); Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put(".locode/ontology/ontology-project/dependency_1.json", content.getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
    }

    @Test
    void dependencyLocationsCannotBeAddedToOtherNativeKinds() throws Exception {
        ProjectArchivePackage source = fixture("full-package"); JSONObject manifest = source.manifest();
        String path = ".locode/config/unowned-dependencies.json";
        nativeObject(manifest, "module", "moduleId", "business", false).getJSONArray("definitions").getJSONObject(0)
                .getJSONArray("locations").add(JSONObject.of("role", "DEPENDENCIES", "path", path));
        manifest.getJSONArray("files").add(JSONObject.of("path", path, "mediaType", "JSON", "bytes", 2, "sha256", "0".repeat(64)));
        Map<String, byte[]> files = new LinkedHashMap<>(source.files()); files.put(path, "[]".getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files)));
    }

    private static JSONObject ontologyDependency() {
        return JSONObject.of("ontologyId", "ontology-project", "version", 1, "fromType", "object", "fromId", "订单",
                "toType", "table", "toId", "table-id", "dependencyKind", "source", "requiredVersion", null, "verificationState", "declared");
    }

    @Test
    void gitAndZipPreserveBusinessDiagnosticsUnresolvedReferencesAndRawSetup() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        JSONObject manifest = source.manifest();
        manifest.getJSONObject("coverage").getJSONArray("diagnostics").add(JSONObject.of("code", "TEST_MISSING_REF", "severity", "ERROR", "message", "Unresolved development reference"));
        JSONObject dependency = manifest.getJSONArray("dependencies").getJSONObject(0);
        dependency.put("toObjectKey", ProjectArchiveSupport.objectKey("api", JSONObject.of("optApiId", "absent-api")));
        dependency.put("dependencyType", "PROJECT");
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        JSONObject application = JSONObject.parseObject(new String(files.get(".locode/application.json"), StandardCharsets.UTF_8));
        JSONObject setup = JSONObject.of("loginPage", "legacy-page", "powerLimit", "legacy-string", "optAgent", JSONObject.of("userCode", "author"),
                "applicationId", "original-app", "logoFileId", "logo", "appName", "Original", "applicationDesc", "description", "topUnit", "original-tenant", "im", JSONObject.of("custom", true));
        application.put("appSetUp", setup); files.put(".locode/application.json", ProjectArchiveSupport.canonicalBytes(application));
        ProjectArchivePackage archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        Assertions.assertEquals("FULL", archive.manifest().getString("packageScope"));
        Assertions.assertEquals("ERROR", archive.manifest().getJSONObject("coverage").getJSONArray("diagnostics").getJSONObject(archive.manifest().getJSONObject("coverage").getJSONArray("diagnostics").size() - 1).getString("severity"));
        byte[] zip = ProjectArchiveIO.writeZip(archive);
        ProjectArchivePackage read = ProjectArchiveIO.readZip(zip);
        Assertions.assertEquals(archive.manifest(), read.manifest());
        Assertions.assertEquals(setup, ProjectArchiveIO.decodeDefinitions(read).stream().filter(value -> "application".equals(value.objectKey().getString("kind"))).findFirst().orElseThrow().body().getJSONObject("appSetUp"));
        Assertions.assertArrayEquals(files.get(".locode/application.json"), ProjectArchiveIO.readTree(ProjectArchiveIO.treeFiles(read)).files().get(".locode/application.json"));
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.validate(archive));
        Path directory = temporary.resolve("raw-business-content");
        ProjectArchiveIO.writeDirectory(directory, archive);
        Assertions.assertEquals(archive.manifest(), ProjectArchiveIO.readDirectory(directory).manifest());
    }

    @Test
    void unresolvedPublishedReferencesAreStoredButReleaseInventoryCannotClaimDrafts() throws Exception {
        ProjectArchivePackage source = fixture("full-package"); JSONObject manifest = source.manifest();
        JSONObject dependency = manifest.getJSONArray("dependencies").getJSONObject(0);
        dependency.put("toObjectKey", ProjectArchiveSupport.objectKey("api", JSONObject.of("optApiId", "absent-api")));
        dependency.put("dependencyType", "PROJECT");
        ProjectArchivePackage archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, source.files()));
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.validate(archive));
        ProjectArchivePackage published = fixture("release-package"); manifest = published.manifest();
        manifest.getJSONArray("dependencies").add(JSONObject.of("fromObjectKey", ProjectArchiveSupport.objectKey("ontology", JSONObject.of("ontologyId", "ontology-project")),
                "toObjectKey", ProjectArchiveSupport.objectKey("api", JSONObject.of("optApiId", "absent-api")),
                "referencePath", "$.definitionJson.actions[0].implementation.optApiId", "dependencyType", "PROJECT", "required", true));
        ProjectArchivePackage release = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, published.files()));
        Assertions.assertEquals("RELEASE", release.manifest().getString("snapshotType"));
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.validate(release));
        JSONObject draftRelease = source.manifest(); draftRelease.put("snapshotType", "RELEASE");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(draftRelease, source.files())));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{invalid", "[]", "{\"pageId\":\"wrong-source\"}", "{\"pageId\":\"page-main\",\"pageId\":\"page-main\"}"})
    void rejectsMalformedNativeBodyOrWrongIdentity(String body) throws Exception {
        ProjectArchivePackage source = fixture("full-package"); Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put("React/sample.page.tsx.json", body.getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
    }

    @Test
    void rawApplicationSetupIsPreservedButNonObjectShapeAndTopLevelGitConfigAreRejected() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        JSONObject setup = JSONObject.of("custom", JSONObject.of("authType", "original-value"));
        ProjectArchivePackage saved = ProjectArchiveIO.prepare(changeJson(source, ".locode/application.json", application -> application.put("appSetUp", setup)));
        Assertions.assertEquals(setup, ProjectArchiveIO.decodeDefinitions(saved).stream().filter(value -> "application".equals(value.objectKey().getString("kind"))).findFirst().orElseThrow().body().getJSONObject("appSetUp"));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(changeJson(source, ".locode/application.json", application -> application.put("appSetUp", "invalid-string"))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(changeJson(source, ".locode/application.json", application -> application.put("gitConfig", new JSONObject()))));
    }

    private Path fixturePath(String name) throws Exception {
        return Path.of(getClass().getResource("/project-version-v2/" + name + "/manifest.json").toURI()).getParent();
    }

    private ProjectArchivePackage fixture(String name) throws Exception { return ProjectArchiveIO.readDirectory(fixturePath(name)); }

    private ProjectArchivePackage mutate(ProjectArchivePackage source, Consumer<JSONObject> change) {
        JSONObject manifest = source.manifest(); change.accept(manifest); return new ProjectArchivePackage(manifest, source.files());
    }

    private ProjectArchivePackage changeJson(ProjectArchivePackage source, String path, Consumer<JSONObject> change) {
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        JSONObject value = JSONObject.parseObject(new String(files.get(path), StandardCharsets.UTF_8)); change.accept(value);
        files.put(path, ProjectArchiveSupport.canonicalBytes(value)); return new ProjectArchivePackage(source.manifest(), files);
    }

    @ParameterizedTest
    @ValueSource(strings = {"full-package", "partial-package"})
    void readsS01FixturesAndRoundTripsTheActualWriter(String name) throws Exception {
        ProjectArchivePackage original = fixture(name);
        ProjectArchivePackage read = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(original));
        Assertions.assertEquals(original.manifest(), read.manifest());
        Assertions.assertEquals(original.files().keySet(), read.files().keySet());
        Assertions.assertTrue(read.files().containsKey("公共/查询.api.json"));
        Assertions.assertFalse(read.files().keySet().stream().anyMatch(path -> path.startsWith("workspace/")));
        for (String path : original.files().keySet()) Assertions.assertArrayEquals(original.files().get(path), read.files().get(path));
        Path output = temporary.resolve(name); ProjectArchiveIO.writeDirectory(output, original);
        Assertions.assertEquals(original.manifest(), ProjectArchiveIO.readDirectory(output).manifest());
        Assertions.assertFalse(read.files().containsKey(".locode/artifact-index.json"));
        Assertions.assertEquals(original.manifest().getJSONArray("objects").stream().mapToInt(value -> ((JSONObject) value).getJSONArray("definitions").size()).sum(), ProjectArchiveIO.decodeDefinitions(read).size());
    }

    @Test
    void aggregateListsRejectUnownedRowsNestedPointersAndDuplicateBodyOwnership() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        String modulesPath = ".locode/config/modules.json";
        JSONArray modules = JSONArray.parseArray(new String(source.files().get(modulesPath), StandardCharsets.UTF_8));
        Assertions.assertEquals(2, modules.size());
        Map<String, byte[]> extraRows = new LinkedHashMap<>(source.files());
        modules.add(JSONObject.of("moduleId", "unlisted-module"));
        extraRows.put(modulesPath, ProjectArchiveSupport.canonicalBytes(modules));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), extraRows)));

        JSONObject nestedManifest = source.manifest();
        JSONObject module = nativeObject(nestedManifest, "module", "moduleId", "business", false);
        JSONObject moduleLocation = module.getJSONArray("definitions").getJSONObject(0).getJSONArray("locations").getJSONObject(0);
        JSONArray nestedRows = JSONArray.parseArray(new String(source.files().get(modulesPath), StandardCharsets.UTF_8));
        int moduleIndex = Integer.parseInt(moduleLocation.getString("pointer").substring(1));
        nestedRows.set(moduleIndex, JSONObject.of("body", nestedRows.get(moduleIndex)));
        moduleLocation.put("pointer", "/" + moduleIndex + "/body");
        Map<String, byte[]> nestedFiles = new LinkedHashMap<>(source.files());
        nestedFiles.put(modulesPath, ProjectArchiveSupport.canonicalBytes(nestedRows));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(nestedManifest, nestedFiles)));

        JSONObject duplicateManifest = source.manifest();
        JSONObject role = nativeObject(duplicateManifest, "role", "roleCode", "role-main", false);
        JSONObject power = nativeObject(duplicateManifest, "role", "roleCode", "role-main", true);
        role.getJSONArray("definitions").getJSONObject(0).put("locations",
                power.getJSONArray("definitions").getJSONObject(0).getJSONArray("locations"));
        Map<String, byte[]> duplicateFiles = new LinkedHashMap<>(source.files());
        duplicateFiles.put(ProjectArchiveLayout.roleInfoPath("role-main"), "null".getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(duplicateManifest, duplicateFiles)));
    }

    @Test
    void fixedRoleCompanionsRepresentEmptyPermissionsAndMissingRoleWithoutInventingBodies() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        ProjectArchivePackage noPowers = removeRoleDefinitions(source, true);
        ProjectArchivePackage read = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(noPowers));
        Assertions.assertEquals("[]", new String(read.files().get(ProjectArchiveLayout.rolePowerPath("role-main")), StandardCharsets.UTF_8));
        Assertions.assertEquals(1, ProjectArchiveIO.decodeDefinitions(read).stream()
                .filter(row -> "role".equals(row.objectKey().getString("kind"))).count());

        ProjectArchivePackage missingRole = removeRoleDefinitions(source, false);
        ProjectArchivePackage missingRead = ProjectArchiveIO.readTree(ProjectArchiveIO.treeFiles(missingRole));
        Assertions.assertEquals("null", new String(missingRead.files().get(ProjectArchiveLayout.roleInfoPath("role-main")), StandardCharsets.UTF_8));
        Assertions.assertEquals(2, ProjectArchiveIO.decodeDefinitions(missingRead).stream()
                .filter(row -> "role".equals(row.objectKey().getString("kind")) && row.sourceKey().containsKey("optApiId")).count());
        Assertions.assertFalse(ProjectArchiveIO.decodeDefinitions(missingRead).stream()
                .anyMatch(row -> "role".equals(row.objectKey().getString("kind")) && row.sourceKey().size() == 1));
        Map<String, byte[]> emptyRole = new LinkedHashMap<>(missingRole.files());
        emptyRole.put(ProjectArchiveLayout.roleInfoPath("role-main"), "[]".getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(missingRole.manifest(), emptyRole)));
    }

    @Test
    void rolePlaceholdersRequireAnOwnedCounterpartInTheExactNativeRoleDirectory() throws Exception {
        ProjectArchivePackage noPowers = removeRoleDefinitions(fixture("full-package"), true);
        Map<String, byte[]> nullFiles = new LinkedHashMap<>(noPowers.files());
        nullFiles.put(ProjectArchiveLayout.roleInfoPath("role-main"), "null".getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(noPowers.manifest(), nullFiles)));

        for (String extra : java.util.List.of(".locode/config/role/other/rolepower.json", ".locode/config/role/other/roleinfo.json", ".locode/config/resource-binding.json")) {
            Map<String, byte[]> files = new LinkedHashMap<>(noPowers.files());
            JSONObject manifest = noPowers.manifest();
            files.put(extra, (extra.endsWith("/roleinfo.json") ? "null" : "[]").getBytes(StandardCharsets.UTF_8));
            manifest.getJSONArray("files").add(JSONObject.of("path", extra, "bytes", 2, "sha256", "0".repeat(64), "mediaType", "JSON"));
            Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files)));
        }

        String companion = ProjectArchiveLayout.rolePowerPath("role-main");
        Map<String, byte[]> incomplete = new LinkedHashMap<>(noPowers.files()); incomplete.remove(companion);
        JSONObject manifest = noPowers.manifest();
        manifest.getJSONArray("files").removeIf(value -> companion.equals(((JSONObject) value).getString("path")));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, incomplete)));
    }

    private static JSONObject nativeObject(JSONObject manifest, String kind, String field, String value, boolean rolePower) {
        return manifest.getJSONArray("objects").stream().map(item -> (JSONObject) item)
                .filter(item -> kind.equals(item.getJSONObject("objectKey").getString("kind"))
                        && value.equals(item.getJSONObject("sourceKey").getString(field))
                        && item.getJSONObject("sourceKey").containsKey("optApiId") == rolePower).findFirst().orElseThrow();
    }

    private static ProjectArchivePackage removeRoleDefinitions(ProjectArchivePackage source, boolean powers) {
        JSONObject manifest = source.manifest(); Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        java.util.Set<JSONObject> removed = new java.util.HashSet<>();
        manifest.getJSONArray("objects").removeIf(value -> {
            JSONObject object = (JSONObject) value;
            boolean remove = "role".equals(object.getJSONObject("objectKey").getString("kind"))
                    && object.getJSONObject("sourceKey").containsKey("optApiId") == powers;
            if (remove) removed.add(object.getJSONObject("objectKey")); return remove;
        });
        manifest.getJSONArray("dependencies").removeIf(value -> removed.contains(((JSONObject) value).getJSONObject("fromObjectKey")));
        manifest.getJSONObject("coverage").getJSONArray("included").removeIf(removed::contains);
        files.put(powers ? ProjectArchiveLayout.rolePowerPath("role-main") : ProjectArchiveLayout.roleInfoPath("role-main"),
                (powers ? "[]" : "null").getBytes(StandardCharsets.UTF_8));
        return ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
    }

    @Test
    void gitTreeUsesBoundedManifestByteValidationAndNeverRepairsBrokenInput() throws Exception {
        ProjectArchivePackage archive = fixture("full-package"); Map<String, byte[]> tree = allEntries(archive);
        Assertions.assertEquals(archive.manifest(), ProjectArchiveIO.readTree(tree).manifest());
        Map<String, byte[]> duplicateJson = new LinkedHashMap<>(tree);
        duplicateJson.put(ProjectArchiveIO.MANIFEST_PATH, new String(tree.get(ProjectArchiveIO.MANIFEST_PATH), StandardCharsets.UTF_8)
            .replace("\"formatVersion\":2", "\"formatVersion\":2,\"formatVersion\":2").getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readTree(duplicateJson));
        Map<String, byte[]> invalidUtf8 = new LinkedHashMap<>(tree); invalidUtf8.put(ProjectArchiveIO.MANIFEST_PATH, new byte[]{(byte) 0xff});
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readTree(invalidUtf8));
        Map<String, byte[]> badDigest = new LinkedHashMap<>(tree); badDigest.get("React/sample.page.tsx.json")[0] ^= 1;
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readTree(badDigest));
        Map<String, byte[]> unsafe = new LinkedHashMap<>(allEntries(archive)); unsafe.put("../outside", new byte[0]);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readTree(unsafe));
    }

    @Test
    void sharedGitDirectoryAndZipWriterPrettyPrintOnlyTheManifestAndPreservePayloadBytes() throws Exception {
        ProjectArchivePackage archive = fixture("full-package"); Map<String, byte[]> tree = ProjectArchiveIO.treeFiles(archive);
        String manifest = new String(tree.get(ProjectArchiveIO.MANIFEST_PATH), StandardCharsets.UTF_8);
        Assertions.assertTrue(manifest.contains("\n"));
        Assertions.assertEquals(archive.manifest(), JSONObject.parseObject(manifest));
        Path output = temporary.resolve("pretty"); ProjectArchiveIO.writeDirectory(output, archive);
        Assertions.assertArrayEquals(tree.get(ProjectArchiveIO.MANIFEST_PATH), Files.readAllBytes(output.resolve(ProjectArchiveIO.MANIFEST_PATH)));
        ProjectArchivePackage zipped = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive));
        for (String path : archive.files().keySet()) {
            Assertions.assertArrayEquals(archive.files().get(path), tree.get(path));
            Assertions.assertArrayEquals(archive.files().get(path), Files.readAllBytes(output.resolve(path)));
            Assertions.assertArrayEquals(archive.files().get(path), zipped.files().get(path));
        }
        Assertions.assertEquals(archive.manifest().getString("contentDigest"), zipped.manifest().getString("contentDigest"));
    }

    @Test
    void nativeBodyRetainsSourcesMarkdownNullsAndFlowRelationships() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        source = ProjectArchiveIO.prepare(changeJson(source, "React/sample.page.tsx.json", page -> {
            page.put("futureNativeAttribute", null);
            page.getJSONObject("pageDefinition").getJSONObject("config").put("source", "export default () => <div>api-query</div>;\r\n");
            page.getJSONObject("pageDefinition").getJSONObject("config").getJSONObject("modules").put("main.tsx", "// page-main\r\nexport const value = null;\r\n");
        }));
        source = ProjectArchiveIO.prepare(changeJson(source, "资料/计划.md.json", document -> document.put("docContent", "# 计划\r\npage-main 原样\r\n")));
        source = ProjectArchiveIO.prepare(changeJson(source, "申请审批/一步.flow.json", flow -> {
            flow.put("nodeList", JSONArray.of(JSONObject.of("nodeId", "native-node", "flowCode", "flow-main", "flowVersion", 1)));
            flow.put("transList", JSONArray.of(JSONObject.of("transId", "native-trans", "startNodeId", "native-node", "endNodeId", "native-node")));
        }));
        ProjectArchivePackage read = ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(source));
        JSONObject page = decoded(read, "page", "page-react", "DRAFT");
        Assertions.assertTrue(page.containsKey("futureNativeAttribute")); Assertions.assertNull(page.get("futureNativeAttribute"));
        Assertions.assertTrue(page.getJSONObject("pageDefinition").getJSONObject("config").getString("source").endsWith("\r\n"));
        Assertions.assertEquals("# 计划\r\npage-main 原样\r\n", decoded(read, "document", "doc-plan", "CURRENT").getString("docContent"));
        Assertions.assertEquals("native-node", decoded(read, "flow", "flow-main", "DRAFT").getJSONArray("nodeList").getJSONObject(0).getString("nodeId"));
        Assertions.assertEquals("native-trans", decoded(read, "flow", "flow-main", "DRAFT").getJSONArray("transList").getJSONObject(0).getString("transId"));
        page.put("pageId", "changed"); Assertions.assertEquals("page-react", decoded(read, "page", "page-react", "DRAFT").getString("pageId"));
        for (String path : source.files().keySet()) Assertions.assertArrayEquals(source.files().get(path), read.files().get(path));
        Assertions.assertFalse(read.files().containsKey(".locode/artifact-index.json"));
    }

    @Test
    void workspaceMetadataRequiresTheCurrentDocTypeContractWithoutRewritingArchiveBytes() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        byte[] original = source.files().get(".locode/workspace-nodes.json");
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        JSONArray nodes = JSONArray.parseArray(new String(original, StandardCharsets.UTF_8));
        nodes.getJSONObject(0).put("fileType", "db");
        files.put(".locode/workspace-nodes.json", nodes.toJSONString().getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
        Assertions.assertArrayEquals(original, source.files().get(".locode/workspace-nodes.json"));
    }

    @Test
    void structuredDocumentContentIsAnEmbeddedJsonValueAndDecodesToDatabaseText() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        JSONObject workspace = JSONObject.parseObject(new String(source.files().get(ProjectArchiveIO.WORKSPACE_PATH), StandardCharsets.UTF_8));
        Assertions.assertInstanceOf(JSONObject.class, workspace.get("docContent"));
        JSONObject databaseBody = decoded(source, "document", "singleton-workspace", "CURRENT");
        Assertions.assertInstanceOf(String.class, databaseBody.get("docContent"));
        Assertions.assertEquals(workspace.getJSONObject("docContent"), JSONObject.parseObject(databaseBody.getString("docContent")));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(changeJson(source,
                ProjectArchiveIO.WORKSPACE_PATH, body -> body.put("docContent", body.getJSONObject("docContent").toJSONString()))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(changeJson(source,
                "资料/计划.md.json", body -> body.put("docContent", new JSONObject()))));
    }

    @Test
    void archiveRejectsMalformedNativeJsonAtTheStorageBoundary() throws Exception {
        ProjectArchivePackage source = fixture("full-package"); Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put("React/sample.page.tsx.json", "{unfinished native JSON".getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
    }

    @Test
    void staticFilesKeepExactBytesAndAreCoveredByTheManifestAndDigest() throws Exception {
        ProjectArchivePackage source = fixture("partial-package");
        String path = ProjectArchiveLayout.STATIC_PREFIX + "模板/config.json";
        byte[] bytes = {0, (byte) 0xff, 13, 10};
        ProjectArchivePackage archive = ProjectArchiveIO.prepare(addFile(source, path, ProjectArchiveLayout.STATIC_MEDIA_TYPE, bytes));
        Assertions.assertNotEquals(source.manifest().getString("contentDigest"), archive.manifest().getString("contentDigest"));
        Assertions.assertEquals(ProjectArchiveIO.decodeDefinitions(source), ProjectArchiveIO.decodeDefinitions(archive));

        Path directory = temporary.resolve("project");
        ProjectArchiveIO.writeDirectory(directory, archive);
        for (ProjectArchivePackage read : java.util.List.of(ProjectArchiveIO.readDirectory(directory),
                ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(archive)),
                ProjectArchiveIO.readTree(ProjectArchiveIO.treeFiles(archive)))) {
            Assertions.assertArrayEquals(bytes, read.files().get(path));
            Assertions.assertEquals(archive.manifest(), read.manifest());
        }
        Map<String, byte[]> tampered = new LinkedHashMap<>(archive.files());
        tampered.get(path)[0] = 1;
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.validate(new ProjectArchivePackage(archive.manifest(), tampered)));
    }

    @Test
    void staticFilesCannotBeNativeDefinitionLocations() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        JSONObject manifest = source.manifest();
        JSONObject location = manifest.getJSONArray("objects").getJSONObject(0).getJSONArray("definitions")
                .getJSONObject(0).getJSONArray("locations").getJSONObject(0);
        String original = location.getString("path");
        String path = ProjectArchiveLayout.STATIC_PREFIX + "definition.json";
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put(path, files.remove(original));
        for (Object value : manifest.getJSONArray("files")) {
            JSONObject item = (JSONObject) value;
            if (original.equals(item.getString("path"))) {
                item.put("path", path);
                item.put("mediaType", ProjectArchiveLayout.STATIC_MEDIA_TYPE);
            }
        }
        location.put("path", path);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files)));
    }

    @ParameterizedTest
    @ValueSource(strings = {".locode/static", ".locode/assets/image.png", ".locode/Static/image.png", ".locode/static/../image.png"})
    void binaryPayloadsRequireAnExactStaticPath(String path) throws Exception {
        ProjectArchivePackage source = fixture("partial-package");
        Assertions.assertThrows(ObjectException.class, () ->
                ProjectArchiveIO.prepare(addFile(source, path, ProjectArchiveLayout.STATIC_MEDIA_TYPE, new byte[]{1})));
    }

    @Test
    void staticPayloadsRequireBinaryMediaTypeAndPortableDirectoryNames() throws Exception {
        ProjectArchivePackage source = fixture("partial-package");
        String first = ProjectArchiveLayout.STATIC_PREFIX + "Templates/a.json";
        String second = ProjectArchiveLayout.STATIC_PREFIX + "templates/b.json";
        Assertions.assertThrows(ObjectException.class, () ->
                ProjectArchiveIO.prepare(addFile(source, first, "JSON", new byte[0])));
        ProjectArchivePackage added = addFile(source, first, ProjectArchiveLayout.STATIC_MEDIA_TYPE, new byte[0]);
        Assertions.assertThrows(ObjectException.class, () ->
                ProjectArchiveIO.prepare(addFile(added, second, ProjectArchiveLayout.STATIC_MEDIA_TYPE, new byte[0])));
    }

    private ProjectArchivePackage addFile(ProjectArchivePackage source, String path, String mediaType, byte[] bytes) {
        JSONObject manifest = source.manifest();
        manifest.getJSONArray("files").add(JSONObject.of("path", path, "mediaType", mediaType,
                "bytes", bytes.length, "sha256", ProjectArchiveSupport.sha256(bytes)));
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put(path, bytes);
        return new ProjectArchivePackage(manifest, files);
    }

    private JSONObject decoded(ProjectArchivePackage archive, String kind, String key, String state) {
        return ProjectArchiveIO.decodeDefinitions(archive).stream().filter(value -> kind.equals(value.objectKey().getString("kind"))
                && key.equals(value.objectKey().getString("portableKey")) && state.equals(value.state())).findFirst().orElseThrow().body();
    }

    @Test
    void archiveChecksOriginalPrimaryKeysAndBodyPointers() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(changeJson(source, "React/sample.page.tsx.json", page -> page.put("pageId", "other"))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, manifest -> {
            JSONObject module = manifest.getJSONArray("objects").stream().map(value -> (JSONObject) value)
                    .filter(value -> "module".equals(value.getJSONObject("objectKey").getString("kind"))).findFirst().orElseThrow();
            module.getJSONArray("definitions").getJSONObject(0).getJSONArray("locations").getJSONObject(0).put("pointer", "/999");
        })));
    }

    @Test
    void partialOmitsFullWorkspaceAndFullCanHaveNoSourceSingleton() throws Exception {
        ProjectArchivePackage source = fixture("partial-package");
        Assertions.assertFalse(source.files().containsKey(ProjectArchiveIO.WORKSPACE_PATH));
        ProjectArchivePackage full = fixture("full-package"); Map<String, byte[]> files = new LinkedHashMap<>(full.files()); files.remove(ProjectArchiveIO.WORKSPACE_PATH);
        JSONObject manifest = full.manifest(); manifest.getJSONArray("files").removeIf(value -> ProjectArchiveIO.WORKSPACE_PATH.equals(((JSONObject) value).getString("path")));
        manifest.getJSONArray("objects").removeIf(value -> "singleton-workspace".equals(((JSONObject) value).getJSONObject("objectKey").getString("portableKey")));
        manifest.getJSONObject("coverage").getJSONArray("included").removeIf(value -> "singleton-workspace".equals(((JSONObject) value).getString("portableKey")));
        ProjectArchivePackage absent = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        Assertions.assertFalse(ProjectArchiveIO.readTree(allEntries(absent)).files().containsKey(ProjectArchiveIO.WORKSPACE_PATH));
        Assertions.assertFalse(ProjectArchiveIO.decodeDefinitions(absent).isEmpty());
    }

    @Test
    void scopeDigestAndWideCompositeIdentitiesSurvive() throws Exception {
        ProjectArchivePackage full = fixture("full-package"), partial = fixture("partial-package");
        Assertions.assertNotEquals(full.manifest().getString("contentDigest"), partial.manifest().getString("contentDigest"));
        JSONObject directory = full.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> "directory".equals(value.getJSONObject("objectKey").getString("kind"))).findFirst().orElseThrow();
        Assertions.assertEquals(160, directory.getJSONObject("sourceKey").getString("id").length());
        Assertions.assertEquals(71, directory.getJSONObject("objectKey").getString("portableKey").length());
    }

    @Test
    void rejectsTamperedBytesAndBusinessDigestWithoutRepairingReads() throws Exception {
        ProjectArchivePackage original = fixture("full-package"); Map<String, byte[]> files = new LinkedHashMap<>(original.files());
        files.get("React/sample.page.tsx.json")[0] ^= 1;
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.validate(new ProjectArchivePackage(original.manifest(), files)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.validate(mutate(original, m -> m.put("contentDigest", "0".repeat(64)))));
    }

    @ParameterizedTest
    @ValueSource(strings = {"../outside.json", "/outside.json", "C:/outside.json", ".git/config", "业务/../outside.json", "CON.txt", "a\\b.json", ".LOCODE/definition.json", "manifest.json/child.json", "MANIFEST.JSON"})
    void rejectsUnsafeZipPathsBeforeReadingAnyBusinessContent(String path) throws Exception {
        byte[] zip = rawZip(Map.of(path, new byte[0]));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip));
    }

    @Test
    void rejectsUnknownTypesSourceAliasesAndScopeStateConflicts() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.put("formatVersion", 1))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("objects").getJSONObject(0).getJSONObject("objectKey").put("kind", "user"))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("objects").getJSONObject(0).put("sourceKey", JSONObject.of("id", "api-cycle")))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.put("snapshotType", "RELEASE"))));
    }

    @Test
    void storesUnresolvedDependenciesButRejectsDuplicateStorageIdentities() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("dependencies").getJSONObject(0).put("toObjectKey", JSONObject.of("kind", "api", "portableKey", "missing")))));
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.prepare(mutate(source, m -> {
            m.getJSONArray("dependencies").add(JSONObject.of("fromObjectKey", JSONObject.of("kind", "api", "portableKey", "api-query"),
                "toObjectKey", JSONObject.of("kind", "flow", "portableKey", "flow-main"), "referencePath", "/normalizedBindings/flow",
                "dependencyType", "PROJECT", "required", true));
        })));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("objects").add(m.getJSONArray("objects").getJSONObject(0)))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> {
            JSONArray definitions = m.getJSONArray("objects").getJSONObject(0).getJSONArray("definitions"); definitions.add(definitions.getJSONObject(0));
        })));
    }

    @Test
    void dependencyVersionsAreNotPartOfTheIdentityOnlyTransportContract() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        for (String kind : java.util.List.of("table", "api", "flow")) {
            Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> {
                String id = "table".equals(kind) ? "table-category" : "api".equals(kind) ? "api-query" : "flow-main";
                m.getJSONArray("dependencies").add(JSONObject.of("fromObjectKey", JSONObject.of("kind", "ontology", "portableKey", "ontology-project"),
                        "toObjectKey", JSONObject.of("kind", kind, "portableKey", id), "referencePath", "/notes/" + kind,
                        "dependencyType", "PROJECT", "required", true, "version", "1"));
            })));
        }
    }

    @Test
    void rejectsExtraFilesDirectoryEntriesAndCaseCollisions() throws Exception {
        ProjectArchivePackage source = fixture("full-package"); Map<String, byte[]> files = new LinkedHashMap<>(source.files()); files.put("unowned.md", new byte[0]);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files)));
        Map<String, byte[]> entries = allEntries(source); entries.put("unowned/", new byte[0]);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(rawZip(entries)));
        entries.remove("unowned/"); entries.put(".locode/APPLICATION.JSON", entries.get(".locode/application.json"));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(rawZip(entries)));
    }

    @Test
    void rejectsInvalidPointersAndInvalidUtf8() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.prepare(mutate(source, m -> m.getJSONArray("objects").getJSONObject(0)
                .getJSONArray("definitions").getJSONObject(0).getJSONArray("locations").getJSONObject(0).put("pointer", "/bad~2"))));
        Map<String, byte[]> files = new LinkedHashMap<>(source.files()); files.put("React/sample.page.tsx.json", new byte[]{(byte) 0xff});
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.decodeDefinitions(ProjectArchiveIO.prepare(new ProjectArchivePackage(source.manifest(), files))));
    }

    @Test
    void archiveRejectsSecretsInvalidContextAndDuplicateJsonKeysButPreservesDiagnostics() throws Exception {
        ProjectArchivePackage source = fixture("full-package");
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.validate(source));
        ProjectArchivePackage unsafe = changeJson(source, ".locode/application.json", application -> application.put("gitConfig", JSONObject.of("tokenCiphertext", "synthetic-test-value")));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.decodeDefinitions(ProjectArchiveIO.prepare(unsafe)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.decodeDefinitions(ProjectArchiveIO.prepare(changeJson(source, ".locode/workspace.json", w -> w.put("docType", "plan")))));
        ProjectArchivePackage diagnosticError = mutate(source, m -> m.getJSONObject("coverage").getJSONArray("diagnostics")
                .add(JSONObject.of("code", "MISSING_BODY", "severity", "ERROR", "message", "Synthetic test diagnostic")));
        ProjectArchivePackage saved = ProjectArchiveIO.prepare(diagnosticError);
        Assertions.assertEquals(saved.manifest(), ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(saved)).manifest());
        Map<String, byte[]> entries = allEntries(source);
        entries.put(ProjectArchiveIO.MANIFEST_PATH, new String(entries.get(ProjectArchiveIO.MANIFEST_PATH), StandardCharsets.UTF_8)
                .replace("\"formatVersion\":2", "\"formatVersion\":2,\"formatVersion\":2").getBytes(StandardCharsets.UTF_8));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(rawZip(entries)));
    }

    @Test
    void rejectsCentralDirectorySymlinksEncryptionAndZip64() throws Exception {
        byte[] normal = ProjectArchiveIO.writeZip(fixture("partial-package"));
        int central = signature(normal, 0x02014b50), end = signature(normal, 0x06054b50);
        byte[] link = normal.clone(); ByteBuffer.wrap(link).order(ByteOrder.LITTLE_ENDIAN).putInt(central + 38, 0xa000 << 16);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(link));
        byte[] encrypted = normal.clone(); encrypted[central + 8] |= 1;
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(encrypted));
        byte[] zip64 = normal.clone(); zip64[end + 10] = (byte) 0xff; zip64[end + 11] = (byte) 0xff;
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip64));
    }

    @Test
    void enforcesCompressedFileTotalAndCountLimitsAndLeavesDestinationUntouched() throws Exception {
        ProjectArchivePackage source = fixture("partial-package"); byte[] zip = ProjectArchiveIO.writeZip(source);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip, new ProjectArchiveIO.Limits(1, 32L << 20, 256L << 20, 10000)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip, new ProjectArchiveIO.Limits(64L << 20, 8, 256L << 20, 10000)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip, new ProjectArchiveIO.Limits(64L << 20, 32L << 20, 100, 10000)));
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.readZip(zip, new ProjectArchiveIO.Limits(64L << 20, 32L << 20, 256L << 20, 1)));
        Path sentinel = temporary.resolve("keep.txt"); Files.writeString(sentinel, "keep");
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.writeDirectory(temporary, source)); Assertions.assertEquals("keep", Files.readString(sentinel));
        Assertions.assertEquals(1, Files.list(temporary).count());
    }

    @Test
    void workspaceUsesTypedIdsAndAllowsUnknownDocumentTypes() {
        JSONArray nodes = JSONArray.of(JSONObject.of("id", "p", "type", "file", "docType", "page", "name", "Page", "remoteId", "same"),
                JSONObject.of("id", "a", "type", "file", "docType", "api", "name", "Api", "remoteId", "same"));
        Assertions.assertEquals(2, WorkspaceFilePaths.paths(nodes).size());
    }

    @ParameterizedTest
    @ValueSource(strings = {".locode", ".LOCODE", "manifest.json", "MANIFEST.JSON"})
    void workspaceCannotClaimArchiveMetadataRoots(String name) {
        JSONArray nodes = JSONArray.of(JSONObject.of("id", "reserved", "type", "directory", "name", name));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceFilePaths.paths(nodes));
    }

    private Map<String, byte[]> allEntries(ProjectArchivePackage source) {
        Map<String, byte[]> result = new LinkedHashMap<>(source.files()); result.put(ProjectArchiveIO.MANIFEST_PATH, ProjectArchiveSupport.canonicalBytes(source.manifest())); return result;
    }

    private byte[] rawZip(Map<String, byte[]> entries) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            for (Map.Entry<String, byte[]> value : entries.entrySet()) { zip.putNextEntry(new ZipEntry(value.getKey())); zip.write(value.getValue()); zip.closeEntry(); }
        }
        return bytes.toByteArray();
    }

    /** 归档根目录自身是符号链接时仍拒绝：数据目录必须是真实目录（祖先路径上的系统级链接不受影响）。 */
    @Test void rootItselfBeingASymbolicLinkIsStillRejected() throws Exception {
        ProjectArchivePackage archive = fixture("full-package");
        Path real = Files.createDirectories(temporary.resolve("real-root"));
        Path link = temporary.resolve("link-root");
        createSymbolicLinkOrSkip(link, real);
        Assertions.assertThrows(ObjectException.class, () -> ProjectArchiveIO.writeDirectory(link, archive));
    }

    private int signature(byte[] bytes, int value) {
        ByteBuffer buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        for (int index = 0; index <= bytes.length - 4; index++) if (buffer.getInt(index) == value) return index;
        throw new AssertionError("ZIP signature missing");
    }
    private void createSymbolicLinkOrSkip(Path link, Path target) throws java.io.IOException {
        try {
            Files.createSymbolicLink(link, target);
        } catch (java.nio.file.FileSystemException failure) {
            String reason = failure.getReason();
            boolean privilegeMissing = "客户端没有所需的特权。".equals(reason)
                    || "A required privilege is not held by the client.".equals(reason);
            if (!System.getProperty("os.name", "").startsWith("Windows") || !privilegeMissing) throw failure;
            org.junit.jupiter.api.Assumptions.abort("Windows symbolic-link privilege missing at " + link + ": " + failure.getReason());
        } catch (UnsupportedOperationException failure) {
            org.junit.jupiter.api.Assumptions.abort("Test filesystem does not support symbolic links");
        }
    }

}
