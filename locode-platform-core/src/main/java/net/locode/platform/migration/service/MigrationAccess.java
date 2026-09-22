package net.locode.platform.migration.service;

import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.springframework.stereotype.Component;

@Component
public class MigrationAccess {
    private final ApplicationManager applications;
    public MigrationAccess(ApplicationManager applications) { this.applications = applications; }
    public void authorize(String tenant, String application, String actor) {
        if (!MigrationPolicy.TENANT.equals(tenant) || !MigrationPolicy.APPLICATION.equals(application)
                || actor == null || actor.isBlank()) { throw MigrationPolicy.error("forbidden"); }
        var app = applications.getApplicationInfoById(MigrationPolicy.APPLICATION);
        if (app == null || !MigrationPolicy.TENANT.equals(app.getTopUnit())
                || !SecurityMetadata.isTenantAdmin(tenant, actor)) { throw MigrationPolicy.error("forbidden"); }
    }
}
