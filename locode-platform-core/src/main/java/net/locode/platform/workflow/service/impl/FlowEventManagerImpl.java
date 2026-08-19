package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.dao.FlowEventDao;
import net.locode.platform.workflow.po.FlowEventInfo;
import net.locode.platform.workflow.service.FlowEventManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;


@Service
@Transactional
public class FlowEventManagerImpl implements FlowEventManager {

    @Autowired
    private FlowEventDao flowEventDao;

    @Override
    public List<FlowEventInfo> listEventForOpt(int maxRows) {
        return flowEventDao.listEventForOpt(maxRows);
    }

    @Override
    public FlowEventInfo getEventByFlowEvent(String flowInstId, String eventName) {
        if(StringUtils.isBlank(flowInstId) || StringUtils.isBlank(eventName)) return null;
        return flowEventDao.getObjectByProperties(
            CollectionsOpt.createHashMap("optState",
                "N", "flowInstId", flowInstId, "eventName", eventName));
    }

    @Override
    @Transactional
    public void saveNewEvent(FlowEventInfo event) {
        flowEventDao.saveNewObject(event);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @Override
    public void updateEvent(FlowEventInfo event) {
        flowEventDao.updateObject(event);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @Override
    public int claimEvent(FlowEventInfo event) {
        return flowEventDao.claimEvent(event);
    }

    @Override
    public int recoverStaleClaims(java.util.Date staleBefore) {
        return flowEventDao.recoverStaleClaims(staleBefore);
    }
}
