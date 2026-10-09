package net.locode.platform.foundation.dao;

import net.locode.platform.foundation.service.OptFlowNoInfoManager;
import net.locode.platform.foundation.service.impl.OptFlowNoInfoManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.UUID;

class OptFlowNoPoolDaoH2Test {
    @Test
    void numberingUsesCanonicalPoolTableAndScopesReservedNumbers() {
        SingleConnectionDataSource dataSource = new SingleConnectionDataSource(
            "jdbc:h2:mem:issue_number_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(dataSource);
            jdbc.execute("create table f_opt_flow_no_info (Owner_Code varchar(80), Code_Code varchar(32),"
                + " Code_Date date, Cur_No bigint, Last_Code_TIME timestamp, Create_TIME timestamp,"
                + " primary key(Owner_Code,Code_Code,Code_Date))");
            jdbc.execute("create table f_opt_flow_no_pool (Owner_Code varchar(80), Code_Code varchar(32),"
                + " Code_Date date, Cur_No bigint, Create_TIME timestamp,"
                + " primary key(Owner_Code,Code_Code,Code_Date,Cur_No))");
            jdbc.update("insert into f_opt_flow_no_pool values (?,?,?,?,?)",
                "app", "PM_ISSUE", OptFlowNoInfoManager.DefaultCodeDate, 7L, new java.util.Date());
            jdbc.update("insert into f_opt_flow_no_pool values (?,?,?,?,?)",
                "other-app", "PM_ISSUE", OptFlowNoInfoManager.DefaultCodeDate, 1L, new java.util.Date());
            OptFlowNoPoolDao pool = new OptFlowNoPoolDao();
            pool.setDataSource(dataSource);
            OptFlowNoInfoDao numbers = new OptFlowNoInfoDao();
            numbers.setDataSource(dataSource);
            OptFlowNoInfoManagerImpl manager = new OptFlowNoInfoManagerImpl();
            ReflectionTestUtils.setField(manager, "optFlowNoPoolDao", pool);
            ReflectionTestUtils.setField(manager, "optFlowNoInfoDao", numbers);

            Assertions.assertEquals(7L, manager.assignNextLsh("app", "PM_ISSUE"));
            Assertions.assertEquals(1L, manager.assignNextLsh("app", "PM_ISSUE"));
            Assertions.assertEquals(2L, manager.assignNextLsh("app", "PM_ISSUE"));
            Assertions.assertEquals(1L, pool.fetchFirstLsh("other-app", "PM_ISSUE", OptFlowNoInfoManager.DefaultCodeDate));
            Assertions.assertEquals(0L, pool.fetchFirstLsh("app", "PM_ISSUE", OptFlowNoInfoManager.DefaultCodeDate));
            Assertions.assertEquals(2L, numbers.getFlowNoById("app", OptFlowNoInfoManager.DefaultCodeDate, "PM_ISSUE").getCurNo());
        } finally {
            dataSource.destroy();
        }
    }
}
