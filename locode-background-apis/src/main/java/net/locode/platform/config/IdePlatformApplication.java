package net.locode.platform.config;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@ComponentScan(basePackages = "net.locode.platform", excludeFilters = @ComponentScan.Filter(
        type = FilterType.REGEX, pattern = "net\\.locode\\.platform\\.specialty\\..*"))
@EnableScheduling
public class IdePlatformApplication {

    public static void main(String[] args) {
        if (java.util.Arrays.asList(args).contains("--locode.bootstrap.enabled=true")) {
            net.locode.installation.OfflineInstallationApplication.run(args);
            return;
        }
        SpringApplication.run(IdePlatformApplication.class, args);
    }

}
