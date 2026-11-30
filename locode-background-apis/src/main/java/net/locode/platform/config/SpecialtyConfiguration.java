package net.locode.platform.config;

import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;

import org.eclipse.jgit.lib.Repository;
import org.eclipse.jgit.storage.file.FileRepositoryBuilder;
import org.eclipse.jgit.transport.CredentialsProvider;
import org.eclipse.jgit.transport.UsernamePasswordCredentialsProvider;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.annotation.Profile;
import org.springframework.context.annotation.Scope;
import org.springframework.context.annotation.ScopedProxyMode;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "locode.specialty", name = "enabled", havingValue = "true")
@ComponentScan("net.locode.platform.specialty")
public class SpecialtyConfiguration {
    @Value("${locode.specialty.catalog-repo-dir}") private Path repositoryDirectory;
    @Value("${locode.specialty.git-branch}") private String branch;
    @Value("${locode.specialty.git-url:}") private String remoteUrl;
    @Value("${locode.specialty.git-username:}") private String username;
    @Value("${locode.specialty.git-token:}") private String token;

    @Bean
    @Profile("default")
    @ConditionalOnProperty(prefix = "locode.specialty", name = "git-mode", havingValue = "remote")
    InitializingBean specialtyCatalogStartup() {
        return () -> SpecialtyCatalogStartup.prepare(repositoryDirectory, remoteUrl, branch, credentials());
    }

    @Bean
    @Lazy
    @Scope(proxyMode = ScopedProxyMode.TARGET_CLASS)
    SpecialtyPrivateArchive specialtyArchive(@Value("${locode.specialty.archive-dir}") Path archiveDirectory)
            throws IOException {
        Path archive = archiveDirectory.toRealPath();
        Path repository = repositoryDirectory.toRealPath();
        if (archive.startsWith(repository) || repository.startsWith(archive)
                || !Files.isRegularFile(archive.resolve("catalog-archive.json"), LinkOption.NOFOLLOW_LINKS)) {
            throw SpecialtyCatalogGit.error("configuration");
        }
        return new SpecialtyPrivateArchive(archive);
    }

    @Bean(destroyMethod = "close")
    @Lazy
    Repository specialtyCatalogRepository() throws IOException {
        Repository repository = new FileRepositoryBuilder().setGitDir(repositoryDirectory.toRealPath().toFile())
                .setMustExist(true).build();
        if (!repository.isBare()) {
            repository.close();
            throw SpecialtyCatalogGit.error("configuration");
        }
        return repository;
    }

    @Bean
    @Lazy
    @Scope(proxyMode = ScopedProxyMode.TARGET_CLASS)
    SpecialtyCatalogGit specialtyCatalogGit(@Qualifier("specialtyCatalogRepository") Repository repository,
                                           @Value("${locode.specialty.git-mode}") String mode) {
        return switch (mode) {
            case "local" -> new SpecialtyCatalogGit(repository, branch, null, null);
            case "remote" -> {
                SpecialtyCatalogGit.validateRemote(remoteUrl);
                yield new SpecialtyCatalogGit(repository, branch, remoteUrl, credentials());
            }
            default -> throw SpecialtyCatalogGit.error("configuration");
        };
    }

    private CredentialsProvider credentials() {
        return token.isBlank() ? null : new UsernamePasswordCredentialsProvider(username, token);
    }
}
