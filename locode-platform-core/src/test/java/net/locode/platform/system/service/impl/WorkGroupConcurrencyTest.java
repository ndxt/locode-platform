package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

class WorkGroupConcurrencyTest {
    @ParameterizedTest
    @CsvSource({"app,false", "app,true", "library,false", "library,true", "workgroup,false", "workgroup,true"})
    void concurrentManagersCannotBothRemoveOrDemoteThemselves(String groupId, boolean demote) throws Exception {
        WorkGroupTestFixture fixture = new WorkGroupTestFixture();
        fixture.seed(groupId, "manager", "manager");
        fixture.seed(groupId, "other", "manager");
        CyclicBarrier snapshotsReady = new CyclicBarrier(2);
        ExecutorService workers = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> first = workers.submit(() -> attempt(fixture, groupId, "manager", demote, snapshotsReady));
            Future<Boolean> second = workers.submit(() -> attempt(fixture, groupId, "other", demote, snapshotsReady));
            int successes = (first.get(15, TimeUnit.SECONDS) ? 1 : 0) + (second.get(15, TimeUnit.SECONDS) ? 1 : 0);
            Assertions.assertEquals(1, successes);
            Assertions.assertEquals(1, fixture.groups.listMemberByRole(groupId, "manager").size());
        } finally {
            workers.shutdownNow();
        }
    }

    private boolean attempt(WorkGroupTestFixture fixture, String groupId, String actor,
                            boolean demote, CyclicBarrier snapshotsReady) {
        TransactionTemplate transaction = new TransactionTemplate(fixture.transaction.getTransactionManager());
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
        try {
            transaction.executeWithoutResult(status -> {
                // Both independent connections establish a snapshot before contending on the owner lock.
                fixture.jdbc.queryForObject("select count(*) from F_WORK_GROUP where GROUP_ID=?", Integer.class, groupId);
                try {
                    snapshotsReady.await(5, TimeUnit.SECONDS);
                } catch (Exception exception) {
                    throw new IllegalStateException(exception);
                }
                if (demote) {
                    fixture.manager.updateGroupMember(fixture.member(groupId, actor, "member"), fixture.user(actor));
                } else {
                    fixture.manager.deleteGroupMember(groupId, actor, fixture.user(actor));
                }
            });
            return true;
        } catch (ObjectException forbidden) {
            return false;
        }
    }
}
