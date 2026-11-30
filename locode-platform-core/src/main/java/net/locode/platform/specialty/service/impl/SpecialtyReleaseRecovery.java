package net.locode.platform.specialty.service.impl;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import net.locode.platform.specialty.service.SpecialtyRelationalManager;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class SpecialtyReleaseRecovery {
    private static final Logger logger = LoggerFactory.getLogger(SpecialtyReleaseRecovery.class);
    private final SpecialtyRelationalManager catalog;

    public SpecialtyReleaseRecovery(SpecialtyRelationalManager catalog) { this.catalog = catalog; }

    @Scheduled(fixedDelayString = "${locode.specialty.release-recovery-ms:30000}")
    public void recover() {
        try {
            catalog.recoverPending();
        } catch (RuntimeException failure) {
            logger.error("Cannot resume the pending specialty release ({})", failure.getClass().getSimpleName());
        }
    }
}
