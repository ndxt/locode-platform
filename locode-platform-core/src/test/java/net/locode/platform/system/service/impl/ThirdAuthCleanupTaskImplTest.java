package net.locode.platform.system.service.impl;

import net.locode.platform.system.dao.ThirdAuthStateDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ThirdAuthCleanupTaskImplTest {

    @Test
    void returnDeletedStateCount() {
        ThirdAuthCleanupTaskImpl task = taskWithDao(new ThirdAuthStateDao() {
            @Override
            public int cleanExpiredStates() {
                return 3;
            }
        });

        Assertions.assertEquals(3, task.cleanExpiredStates());
    }

    @Test
    void returnZeroWhenCleanupFails() {
        ThirdAuthCleanupTaskImpl task = taskWithDao(new ThirdAuthStateDao() {
            @Override
            public int cleanExpiredStates() {
                throw new IllegalStateException("database unavailable");
            }
        });

        Assertions.assertEquals(0, task.cleanExpiredStates());
    }

    private static ThirdAuthCleanupTaskImpl taskWithDao(ThirdAuthStateDao dao) {
        ThirdAuthCleanupTaskImpl task = new ThirdAuthCleanupTaskImpl();
        ReflectionTestUtils.setField(task, "thirdAuthStateDao", dao);
        return task;
    }
}
