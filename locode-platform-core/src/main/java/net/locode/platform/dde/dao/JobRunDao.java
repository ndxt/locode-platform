package net.locode.platform.dde.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.dde.po.JobRun;
import org.springframework.stereotype.Repository;

/**
 * 作业运行实例 DAO。基础 CRUD 由 BaseDaoImpl 提供；
 * 状态/进度更新与关系查询在 JobRunManager 中通过 DatabaseOptUtils 执行。
 */
@Repository
public class JobRunDao extends BaseDaoImpl<JobRun, String> {
}
