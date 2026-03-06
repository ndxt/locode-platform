package net.locode.platform.foundation.service.impl;

import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.dao.OptFlowNoInfoDao;
import net.locode.platform.foundation.dao.OptFlowNoPoolDao;
import net.locode.platform.foundation.po.OptFlowNoInfo;
import net.locode.platform.foundation.po.OptFlowNoPool;
import net.locode.platform.foundation.service.OptFlowNoInfoManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@Transactional
public class OptFlowNoInfoManagerImpl implements OptFlowNoInfoManager {

    public static final Logger logger = LoggerFactory.getLogger(OptFlowNoInfoManagerImpl.class);

    @Autowired
    private OptFlowNoInfoDao optFlowNoInfoDao;

    @Autowired
    private OptFlowNoPoolDao optFlowNoPoolDao;

    /*
     * 获取最新的流水号，并标记+1
     */
    private synchronized long newNextLsh(String ownerCode, String codeCode, Date codeDate) {
        if (StringUtils.isBlank(ownerCode)) {
            ownerCode = OptFlowNoInfoManager.DefaultOwnerCode;
        }
        //Date codeDate = DatetimeOpt.truncateToDay(codeBaseDate);
        // DatetimeOpt.convertSqlDate(codeBaseDate);
        /*DatabaseOptUtils.doExecuteSql(optFlowNoInfoDao,
            "update f_opt_flow_no_info set CUR_NO = CUR_NO+1 where OWNER_CODE=? and CODE_DATE=? and CODE_CODE=?",
            new Object[]{ownerCode, codeDate, codeCode});*/

        OptFlowNoInfo noInfo = optFlowNoInfoDao.getFlowNoById(ownerCode, codeDate, codeCode);
        long nextCode = 1L;
        if(noInfo == null){
            noInfo = new OptFlowNoInfo(ownerCode, codeDate, codeCode);
            noInfo.setCurNo(nextCode);
            noInfo.setCreateTime(DatetimeOpt.currentUtilDate());
            optFlowNoInfoDao.saveNewOptFlowNoInfo(noInfo);
        } else {
            DatabaseOptUtils.doExecuteSql(optFlowNoInfoDao,
                    "update f_opt_flow_no_info set CUR_NO = CUR_NO+1, Last_Code_TIME = ? where OWNER_CODE=? and CODE_DATE=? and CODE_CODE=?",
                    new Object[]{DatetimeOpt.currentUtilDate(), ownerCode, codeDate, codeCode});
            nextCode = noInfo.getCurNo()+1L;
        }
        long savedCurCode = nextCode;
        //检查新生产的号是否已经被预留
        while(true) {
            OptFlowNoPool poolNo = optFlowNoPoolDao.getFlowNoPoolById(ownerCode, codeDate, codeCode, nextCode);
            //没有被预留
            if (poolNo == null) {
                break;
            }
            nextCode++;
        }
        //有预留的编码
        if(nextCode >  savedCurCode){
            noInfo.setCurNo(nextCode);
            noInfo.setLastCodeTime(DatetimeOpt.currentUtilDate());
            optFlowNoInfoDao.updateOptFlowNoInfo(noInfo);
        }
        return nextCode;
    }

    @Override
    @Transactional
    public synchronized boolean reserveLsh(String ownerCode, String codeCode, Date codeBaseDate, Long lsh) {
        if (StringUtils.isBlank(ownerCode)) {
            ownerCode = OptFlowNoInfoManager.DefaultOwnerCode;
        }
        Date codeDate = DatetimeOpt.truncateToDay(codeBaseDate);
        OptFlowNoInfo noInfo = optFlowNoInfoDao.getFlowNoById(ownerCode, codeDate, codeCode);
        Long cur = noInfo == null ? 0 : noInfo.getCurNo();
        if (lsh > cur) {
            OptFlowNoPool dbPool = optFlowNoPoolDao.getFlowNoPoolById(ownerCode, codeDate, codeCode, lsh);
            if (dbPool != null) {
                return false;
            }
            OptFlowNoPool pool = new OptFlowNoPool(ownerCode, codeDate, codeCode, lsh);
            pool.setCreateTime(DatetimeOpt.currentUtilDate());
            optFlowNoPoolDao.saveNewFlowNoPool(pool);
            return true;
        }
        return false;
    }

    /*
     * 以天为单位记录流水号
     */
    @Override
    public long newNextLshBaseDay(String ownerCode, String codeCode, Date codeBaseDate) {
        return newNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToDay(codeBaseDate));
    }

    /*
     * 以月为单位记录流水号
     */
    @Override
    public long newNextLshBaseMonth(String ownerCode, String codeCode, Date codeBaseDate) {
        return newNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToMonth(codeBaseDate));
    }

    /*
     * 以年为单位记录流水号
     */
    @Override
    public long newNextLshBaseYear(String ownerCode, String codeCode, Date codeBaseDate) {
        return newNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToYear(codeBaseDate));
    }

    /*
     * 获取下一个流水号，流水好是根据 拥有者、类别代码、编码的基准时间这个时间是按照周来编制的就是同一周中顺序编号
     *
     * @param ownerCode    根据 拥有者
     * @param codeCode     类别代码
     * @param codeBaseDate 编码的基准时间
     * @return 返回流水号
     */
    @Override
    public long newNextLshBaseWeek(String ownerCode, String codeCode, Date codeBaseDate) {
        return newNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToWeek(codeBaseDate));
    }

    @Override
    public long newNextLsh(String codeCode) {
        return newNextLsh(DefaultOwnerCode, codeCode, DefaultCodeDate);
    }

    @Override
    public long newNextLsh(String ownerCode, String codeCode) {
        return newNextLsh(ownerCode, codeCode, DefaultCodeDate);
    }

    /*
     * 查看最新流水号
     */
    @Override
    @Transactional
    public synchronized long viewNextLsh(String ownerCode, String codeCode, Date codeBaseDate) {
        Date codeDate = DatetimeOpt.truncateToDay(codeBaseDate);
        if (StringUtils.isBlank(ownerCode)) {
            ownerCode = OptFlowNoInfoManager.DefaultOwnerCode;
        }
        OptFlowNoInfo noInfo = optFlowNoInfoDao.getFlowNoById(ownerCode, codeDate, codeCode);
        if (noInfo == null) {
            noInfo = new OptFlowNoInfo(ownerCode, codeDate, codeCode);
            noInfo.setCurNo(0L);
            noInfo.setCreateTime(DatetimeOpt.currentUtilDate());
            optFlowNoInfoDao.saveNewOptFlowNoInfo(noInfo);
        }
        return noInfo.getCurNo() + 1;
    }

    @Override
    @Transactional
    public long viewNextLshBaseDay(String ownerCode, String codeCode, Date codeBaseDate) {
        return viewNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToDay(codeBaseDate));
    }

    @Override
    @Transactional
    public long viewNextLshBaseMonth(String ownerCode, String codeCode, Date codeBaseDate) {
        return viewNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToMonth(codeBaseDate));
    }

    @Override
    @Transactional
    public long viewNextLshBaseYear(String ownerCode, String codeCode, Date codeBaseDate) {
        return viewNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToYear(codeBaseDate));
    }

    @Override
    public long viewNextLshBaseWeek(String ownerCode, String codeCode, Date codeBaseDate) {
        return viewNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToWeek(codeBaseDate));
    }

    @Override
    @Transactional
    public long viewNextLsh(String codeCode) {
        return viewNextLsh(DefaultOwnerCode, codeCode, DefaultCodeDate);
    }

    @Override
    @Transactional
    public long viewNextLsh(String ownerCode, String codeCode) {
        return viewNextLsh(ownerCode, codeCode, DefaultCodeDate);
    }

    @Override
    @Transactional
    public synchronized void recordNextLsh(String ownerCode, String codeCode,
                                           Date codeBaseDate, long currCode) {
        if (StringUtils.isBlank(ownerCode)) {
            ownerCode = OptFlowNoInfoManager.DefaultOwnerCode;
        }
        Date codeDate = DatetimeOpt.truncateToDay(codeBaseDate);
        // 如果是从池中取出的，在池中删除
        OptFlowNoPool poolNo = optFlowNoPoolDao.getFlowNoPoolById(ownerCode, codeDate, codeCode, currCode);
        if (poolNo != null) {
            optFlowNoPoolDao.deleteObject(poolNo);
            return;
        }

        OptFlowNoInfo noInfo = optFlowNoInfoDao.getFlowNoById(ownerCode, codeDate, codeCode);
        if (noInfo == null) {
            noInfo = new OptFlowNoInfo(ownerCode, codeDate, codeCode);
            noInfo.setCurNo(currCode);
            noInfo.setCreateTime(DatetimeOpt.currentUtilDate());
            optFlowNoInfoDao.saveNewOptFlowNoInfo(noInfo);
        } else {
            if (noInfo.getCurNo() < currCode) {
                //存在跨号，将中间的号码保存至OptFlowNoPool中
                if (currCode - noInfo.getCurNo() > 1) {
                    long startIdx = noInfo.getCurNo() + 1;
                    for (long i = startIdx; i < currCode; i++) {
                        OptFlowNoPool pool = new OptFlowNoPool(ownerCode, codeDate, codeCode, i);
                        pool.setCreateTime(DatetimeOpt.currentUtilDate());
                        optFlowNoPoolDao.saveNewFlowNoPool(pool);
                    }
                }
                noInfo.setCurNo(currCode);
                noInfo.setLastCodeTime(DatetimeOpt.currentUtilDate());
                optFlowNoInfoDao.updateOptFlowNoInfo(noInfo);
            }
        }
    }

    @Override
    @Transactional
    public void recordNextLshBaseDay(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        recordNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToDay(codeBaseDate), currCode);
    }

    @Override
    @Transactional
    public void recordNextLshBaseMonth(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        recordNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToMonth(codeBaseDate), currCode);
    }

    @Override
    @Transactional
    public void recordNextLshBaseYear(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        recordNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToYear(codeBaseDate), currCode);
    }

    @Override
    public void recordNextLshBaseWeek(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        recordNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToWeek(codeBaseDate), currCode);
    }

    @Override
    @Transactional
    public void recordNextLsh(String codeCode, long currCode) {
        recordNextLsh(DefaultOwnerCode, codeCode, DefaultCodeDate, currCode);
    }

    @Override
    @Transactional
    public void recordNextLsh(String ownerCode, String codeCode, long currCode) {
        recordNextLsh(ownerCode, codeCode, DefaultCodeDate, currCode);
    }

    @Override
    @Transactional
    public synchronized long assignNextLsh(String ownerCode, String codeCode, Date codeBaseDate) {
        /*Map map=new HashMap();
        map.put("ownerCode", ownerCode);
        map.put("codeCode", codeCode);
        map.put("codeBaseDate", String.valueOf(codeBaseDate));*/
        if (StringUtils.isBlank(ownerCode)) {
            ownerCode = OptFlowNoInfoManager.DefaultOwnerCode;
        }
        long minPoolNo = optFlowNoPoolDao.fetchFirstLsh(ownerCode, codeCode, codeBaseDate);
        if (minPoolNo > 0) {
            optFlowNoPoolDao.deleteObjectById(ownerCode, DatetimeOpt.convertToSqlDate(codeBaseDate), codeCode, minPoolNo);
            return minPoolNo;
        } else {
            return newNextLsh(ownerCode, codeCode, codeBaseDate);
        }
    }

    @Override
    @Transactional
    public long assignNextLshBaseDay(String ownerCode, String codeCode, Date codeBaseDate) {
        return assignNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToDay(codeBaseDate));
    }

    @Override
    @Transactional
    public long assignNextLshBaseMonth(String ownerCode, String codeCode, Date codeBaseDate) {
        return assignNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToMonth(codeBaseDate));
    }

    @Override
    @Transactional
    public long assignNextLshBaseYear(String ownerCode, String codeCode, Date codeBaseDate) {
        return assignNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToYear(codeBaseDate));
    }

    @Override
    public long assignNextLshBaseWeek(String ownerCode, String codeCode, Date codeBaseDate) {
        return assignNextLsh(ownerCode, codeCode, DatetimeOpt.truncateToWeek(codeBaseDate));
    }

    @Override
    @Transactional
    public long assignNextLsh(String ownerCode, String codeCode) {
        return assignNextLsh(ownerCode, codeCode, DefaultCodeDate);
    }

    @Override
    @Transactional
    public long assignNextLsh(String codeCode) {
        return assignNextLsh(DefaultOwnerCode, codeCode, DefaultCodeDate);
    }

    @Override
    @Transactional
    public void releaseLsh(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        if (StringUtils.isBlank(ownerCode)) {
            ownerCode = OptFlowNoInfoManager.DefaultOwnerCode;
        }
        OptFlowNoPool obj = new OptFlowNoPool();
        obj.setOwnerCode(ownerCode);
        obj.setCodeDate(DatetimeOpt.convertToSqlDate(codeBaseDate));
        obj.setCodeCode(codeCode);
        obj.setCurNo(currCode);
        obj.setCreateTime(DatetimeOpt.currentUtilDate());
        optFlowNoPoolDao.saveNewFlowNoPool(obj);
    }

    @Override
    @Transactional
    public void releaseLshBaseDay(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        releaseLsh(ownerCode, codeCode, DatetimeOpt.truncateToDay(codeBaseDate), currCode);
    }

    @Override
    @Transactional
    public void releaseLshBaseMonth(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        releaseLsh(ownerCode, codeCode, DatetimeOpt.truncateToMonth(codeBaseDate), currCode);
    }

    @Override
    @Transactional
    public void releaseLshBaseYear(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        releaseLsh(ownerCode, codeCode, DatetimeOpt.truncateToYear(codeBaseDate), currCode);
    }

    @Override
    public void releaseLshBaseWeek(String ownerCode, String codeCode, Date codeBaseDate, long currCode) {
        releaseLsh(ownerCode, codeCode, DatetimeOpt.truncateToWeek(codeBaseDate), currCode);
    }

    @Override
    @Transactional
    public void releaseLsh(String ownerCode, String codeCode, long currCode) {
        releaseLsh(ownerCode, codeCode, DefaultCodeDate, currCode);
    }

    @Override
    @Transactional
    public void releaseLsh(String codeCode, long currCode) {
        releaseLsh(DefaultOwnerCode, codeCode, DefaultCodeDate, currCode);
    }

    @Override
    @Transactional
    public List<OptFlowNoPool> listLshInPool(String ownerCode, String codeCode,
                                             Date codeBaseDate, PageDesc pageDesc) {
        Map<String, Object> filterMap = new HashMap<>();
        if (StringUtils.isBlank(ownerCode)) {
            ownerCode = OptFlowNoInfoManager.DefaultOwnerCode;
        }
        filterMap.put("ownerCode", ownerCode);
        filterMap.put("codeDate", codeBaseDate);
        filterMap.put("codeCode", codeCode);

        return optFlowNoPoolDao.listLshInPool(filterMap, pageDesc);
    }

    @Override
    @Transactional
    public List<OptFlowNoPool> listLshBaseDayInPool(String ownerCode,
                                                    String codeCode, Date codeBaseDate, PageDesc pageDesc) {
        return listLshInPool(ownerCode, codeCode, DatetimeOpt.truncateToDay(codeBaseDate), pageDesc);
    }

    @Override
    @Transactional
    public List<OptFlowNoPool> listLshBaseMonthInPool(String ownerCode,
                                                      String codeCode, Date codeBaseDate, PageDesc pageDesc) {
        return listLshInPool(ownerCode, codeCode, DatetimeOpt.truncateToMonth(codeBaseDate), pageDesc);
    }

    @Override
    @Transactional
    public List<OptFlowNoPool> listLshBaseYearInPool(String ownerCode,
                                                     String codeCode, Date codeBaseDate, PageDesc pageDesc) {
        return listLshInPool(ownerCode, codeCode, DatetimeOpt.truncateToYear(codeBaseDate), pageDesc);
    }

    @Override
    public List<OptFlowNoPool> listLshBaseWeekInPool(String ownerCode, String codeCode, Date codeBaseDate, PageDesc pageDesc) {
        return listLshInPool(ownerCode, codeCode, DatetimeOpt.truncateToWeek(codeBaseDate), pageDesc);
    }

    @Override
    @Transactional
    public List<OptFlowNoPool> listLshInPool(String ownerCode,
                                             String codeCode, PageDesc pageDesc) {
        return listLshInPool(ownerCode, codeCode, DefaultCodeDate, pageDesc);
    }

    @Override
    @Transactional
    public List<OptFlowNoPool> listLshInPool(String codeCode, PageDesc pageDesc) {
        return listLshInPool(DefaultOwnerCode, codeCode, DefaultCodeDate, pageDesc);
    }

}
