package net.locode.platform.workflow.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.po.FlowEventInfo;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class FlowEventDao extends BaseDaoImpl<FlowEventInfo, String> {
    //public static final Logger logger = LoggerFactory.getLogger(FlowEventDao.class);

    /**
     * 获取所有的未处理事件，用于定时任务
     * @param maxRows 最大行数
     * @return 待处理的任务
     */
    public List<FlowEventInfo> listEventForOpt(int maxRows) {
        return this.listObjectsByProperties(
            CollectionsOpt.createHashMap("optState",
                "N"), 0, maxRows);
    }
}
