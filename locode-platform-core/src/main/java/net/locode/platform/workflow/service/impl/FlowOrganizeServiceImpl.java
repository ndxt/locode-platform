package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.workflow.dao.FlowOrganizeDao;
import net.locode.platform.workflow.po.FlowOrganize;
import net.locode.platform.workflow.service.FlowOrganizeService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 工作流机构服务实现：仅依赖 FlowOrganizeDao，方法体自 FlowInstManagerImpl 原样迁移。
 */
@Service
public class FlowOrganizeServiceImpl implements FlowOrganizeService {

    @Autowired
    private FlowOrganizeDao flowOrganizeDao;

    @Override
    public void assignFlowOrganize(String flowInstId, String roleCode,
                                   String unitCode) {
        Date assignDate = new Date(System.currentTimeMillis());
        FlowOrganize dbObj = flowOrganizeDao.getFlowOrganizeById(flowInstId, unitCode, roleCode);
        if (dbObj == null || StringBaseOpt.isNvl(dbObj.getUnitCode())) {
            flowOrganizeDao.mergeObject(new FlowOrganize(flowInstId, unitCode, roleCode, assignDate));
        }

    }

    @Override
    public void assignFlowOrganize(String flowInstId, String roleCode,
                                   List<String> unitCodeSet) {
        if (unitCodeSet == null) {
            return;
        }
        Date assignDate = new Date(System.currentTimeMillis());
        List<FlowOrganize> flowOrganizes = flowOrganizeDao.listFlowOrganizeByRole(flowInstId, roleCode);
        if(flowOrganizes != null){
            for(FlowOrganize organize : flowOrganizes){
                if(!unitCodeSet.contains(organize.getUnitCode())){
                    flowOrganizeDao.deleteObject(organize);
                }
            }
        }
        for (String unitCode : unitCodeSet) {
            if (StringUtils.isNotBlank(unitCode)) {
                boolean indb =false;
                if(flowOrganizes!=null) {
                    for (FlowOrganize organize : flowOrganizes) {
                        if (unitCode.equals(organize.getUnitCode())) {
                            indb = true;
                            break;
                        }
                    }
                }
                if(!indb) {
                    flowOrganizeDao.saveNewObject(
                            new FlowOrganize(flowInstId, unitCode, roleCode, assignDate));
                }
            }
        }
    }

    @Override
    public void assignFlowOrganize(String flowInstId, String roleCode,
                                   String unitCode, String authDesc) {
        Date assignDate = new Date(System.currentTimeMillis());
        FlowOrganize dbObj = flowOrganizeDao.getFlowOrganizeById(flowInstId, unitCode, roleCode);
        if (dbObj == null || StringBaseOpt.isNvl(dbObj.getUnitCode())) {
            FlowOrganize orgObj = new FlowOrganize(flowInstId, unitCode, roleCode, assignDate);
            orgObj.setAuthDesc(authDesc);
            flowOrganizeDao.mergeObject(orgObj);
        }
    }

    @Override
    public void assignFlowOrganize(String flowInstId, String roleCode,
                                   List<String> unitCodeSet, String authDesc) {
        Date assignDate = new Date(System.currentTimeMillis());
        if (unitCodeSet != null) {
            for (String unitCode : unitCodeSet) {
                if (StringUtils.isNotBlank(unitCode)) {
                    FlowOrganize dbObj = flowOrganizeDao.getFlowOrganizeById(flowInstId, unitCode, roleCode);
                    if (dbObj == null || StringBaseOpt.isNvl(dbObj.getUnitCode())) {
                        FlowOrganize orgObj = new FlowOrganize(flowInstId, unitCode, roleCode, assignDate);
                        orgObj.setAuthDesc(authDesc);
                        flowOrganizeDao.mergeObject(orgObj);
                    }
                }
            }
        }
    }

    @Override
    public void deleteFlowOrganize(String flowInstId, String roleCode,
                                   String unitCode) {
        flowOrganizeDao.deleteFlowOrganizeById(flowInstId, unitCode, roleCode);

    }

    @Override
    public void deleteFlowOrganize(String flowInstId, String roleCode) {
        flowOrganizeDao.deleteFlowOrganize(flowInstId, roleCode);
    }


    @Override
    public Map<String, List<String>> viewFlowOrganize(String flowInstId) {
        List<FlowOrganize> units = flowOrganizeDao.listFlowOrganize(flowInstId);
        Map<String, List<String>> orgs = new HashMap<>();
        if (null != units) {
            for (FlowOrganize unit : units) {
                List<String> us = orgs.get(unit.getRoleCode());
                if (us == null) {
                    us = new ArrayList<>();
                }
                us.add(unit.getUnitCode());
                orgs.put(unit.getRoleCode(), us);
            }
        }
        return orgs;
    }

    @Override
    public List<FlowOrganize> viewFlowOrganizeList(String flowInstId, String roleCode) {
        return new ArrayList<>(
                flowOrganizeDao.listFlowOrganizeByRole(flowInstId, roleCode));
    }
}
