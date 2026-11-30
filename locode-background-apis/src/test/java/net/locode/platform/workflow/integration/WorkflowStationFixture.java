package net.locode.platform.workflow.integration;

import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.CachedDataSupplier;
import org.springframework.beans.factory.annotation.Autowired;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Real, tenant-scoped station memberships for workflow integration tests. */
abstract class WorkflowStationFixture {
    @Autowired private UnitInfoDao stationsUnitDao;
    @Autowired private UserUnitDao membershipDao;
    @Autowired private CachedDataSupplier directory;

    void seedStation(String tenant, String unitCode, String station, String... users) {
        UnitInfo unit = new UnitInfo();
        unit.setUnitCode(unitCode);
        unit.setTopUnit(tenant);
        unit.setUnitName(unitCode);
        unit.setUnitStatus("T");
        stationsUnitDao.mergeObject(unit);
        for (String user : users) {
            UserUnit row = new UserUnit();
            String key = unitCode + "/" + station + "/" + user;
            row.setUserUnitId(UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString().replace("-", ""));
            row.setTopUnit(tenant);
            row.setUnitCode(unitCode);
            row.setUserCode(user);
            row.setUserRank("YG");
            row.setUserStation(station);
            row.setRelType("T");
            membershipDao.mergeObject(row);
        }
        CodeRepositoryCache.setCachedDataSupplier(directory);
        CodeRepositoryCache.evictCache("UnitInfo", tenant);
        CodeRepositoryCache.evictCache("UserUnit", tenant);
    }
}
