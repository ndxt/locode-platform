package net.locode.platform.config;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.ComponentScan;

@SpringBootApplication
@ComponentScan(basePackages = "net.locode.platform")
public class IdePlatformApplication {

    public static void main(String[] args) {
        SpringApplication.run(IdePlatformApplication.class, args);
    }

}
