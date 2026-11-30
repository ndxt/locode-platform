package net.locode.platform.config;

import com.centit.support.common.ObjectException;

import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;

import org.eclipse.jgit.api.Git;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.BeanCreationException;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.ScannedGenericBeanDefinition;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

class SpecialtyConfigurationTest {
    @TempDir
    Path root;

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(SpecialtyConfiguration.class)
            .withPropertyValues("locode.specialty.git-mode=local", "locode.specialty.git-branch=main",
                    "locode.specialty.git-url=http://gitlab.centit.com/gitlab/ctm/centit/specialty.git",
                    "locode.specialty.git-username=oauth2", "locode.specialty.git-token=",
                    "locode.specialty.catalog-repo-dir=unused-repository", "locode.specialty.archive-dir=unused-archive")
            .withInitializer(context -> context.addBeanFactoryPostProcessor(factory -> {
                // Inspect registration without starting company Git sync or connecting SQL and ES.
                for (String name : factory.getBeanDefinitionNames()) {
                    var definition = factory.getBeanDefinition(name);
                    if (definition instanceof ScannedGenericBeanDefinition || name.equals("specialtyCatalogStartup")) {
                        definition.setLazyInit(true);
                    }
                }
            }));

    @ParameterizedTest
    @CsvSource({",,true", "local-h2,,false", "offline-install,,false", ",false,false", "local-h2,true,true"})
    void applicationYamlEnablesCompanyByDefaultAndHonorsDeploymentOverride(String profile, String override,
                                                                           boolean expected) {
        var config = new ApplicationContextRunner().withPropertyValues(
                "spring.config.location=classpath:/application.yaml", "LOCODE_APP_HOME=" + root)
                .withInitializer(context -> {
                    String name = StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME;
                    Map<String, Object> variables = override == null ? Map.of()
                            : Map.of("LOCODE_SPECIALTY_ENABLED", override);
                    context.getEnvironment().getPropertySources()
                            .replace(name, new SystemEnvironmentPropertySource(name, variables));
                    new ConfigDataApplicationContextInitializer().initialize(context);
                });
        if (profile != null) config = config.withPropertyValues("spring.profiles.active=" + profile);
        config.run(context -> {
            Assertions.assertNull(context.getStartupFailure());
            boolean enabled = context.getEnvironment().getProperty("locode.specialty.enabled", Boolean.class, false);
            Assertions.assertEquals(expected, enabled);
        });
    }

    @ParameterizedTest
    @CsvSource({",default,remote,false", "false,default,remote,false", "true,default,remote,true",
            "true,default,local,false", "true,offline,remote,false"})
    void registersDomainAndCompanySyncOnlyWhenSelected(String enabled, String profile, String mode,
                                                        boolean shouldSync) {
        var configured = runner.withPropertyValues("spring.profiles.active=" + profile,
                "locode.specialty.git-mode=" + mode);
        if (enabled != null) configured = configured.withPropertyValues("locode.specialty.enabled=" + enabled);
        configured.run(context -> {
            Assertions.assertNull(context.getStartupFailure());
            for (String bean : new String[]{"specialtyController", "specialtySubmissionController",
                    "specialtyIndexWorker", "specialtyArchive", "specialtyCatalogRepository", "specialtyCatalogGit"}) {
                Assertions.assertEquals(Boolean.parseBoolean(enabled), context.containsBean(bean), bean);
            }
            Assertions.assertEquals(shouldSync, context.containsBean("specialtyCatalogStartup"));
        });
    }

    @Test
    void localStorageCanBeProvisionedAfterStartup() {
        Path archive = root.resolve("private");
        Path repo = root.resolve("content.git");
        runner.withPropertyValues("locode.specialty.enabled=true", "locode.specialty.git-mode=local",
                "locode.specialty.archive-dir=" + archive, "locode.specialty.catalog-repo-dir=" + repo)
                .run(context -> {
                    Assertions.assertNull(context.getStartupFailure());
                    var files = context.getBean(SpecialtyPrivateArchive.class);
                    var catalog = context.getBean(SpecialtyCatalogGit.class);
                    Assertions.assertFalse(Files.exists(archive));
                    Assertions.assertFalse(Files.exists(repo));
                    Assertions.assertThrows(BeanCreationException.class, () -> files.verify("configured"));
                    Assertions.assertThrows(BeanCreationException.class, () -> catalog.manifestHash("unknown", "batch"));

                    Path source = root.resolve("source");
                    try (Git checkout = Git.init().setDirectory(source.toFile()).setInitialBranch("main").call()) {
                        Files.writeString(source.resolve("release.json"), "{}");
                        checkout.add().addFilepattern("release.json").call();
                        var commit = checkout.commit().setMessage("Fixture").setAuthor("Fixture", "fixture@example.test")
                                .setCommitter("Fixture", "fixture@example.test").call();
                        Git.cloneRepository().setURI(source.toUri().toString()).setBare(true)
                                .setDirectory(repo.toFile()).call().close();
                        Files.createDirectory(archive);
                        Files.writeString(archive.resolve("catalog-archive.json"),
                                "{\"schemaVersion\":1,\"archiveId\":\"configured\"}");
                        files.verify("configured");
                        Assertions.assertThrows(ObjectException.class, () -> files.verify("different"));
                        Assertions.assertEquals(PublicationDigest.digest(Map.of()),
                                catalog.manifestHash(commit.name(), "release.json"));
                    }
                });
    }
}
