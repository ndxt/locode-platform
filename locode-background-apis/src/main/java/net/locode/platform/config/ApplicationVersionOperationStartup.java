package net.locode.platform.config;

import net.locode.platform.application.service.ApplicationVersionOperationManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Main API only. Interrupted intents are flagged for manual review; nothing is resumed. */
@Component
public class ApplicationVersionOperationStartup implements ApplicationRunner {
    @Autowired private ApplicationVersionOperationManager operationManager;

    @Override
    public void run(ApplicationArguments arguments) { operationManager.recoverInterruptedOperations(); }
}
