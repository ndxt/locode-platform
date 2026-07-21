package net.locode.platform.config;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@ComponentScan(basePackages = "net.locode.platform")
@EnableScheduling
public class IdePlatformApplication {

    public static void main(String[] args) {
        SpringApplication.run(IdePlatformApplication.class, args);
    }

}
