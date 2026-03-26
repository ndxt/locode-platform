package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.CompileProblemsDao;
import net.locode.platform.application.po.CompileProblems;
import net.locode.platform.application.service.ProblemManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class ProblemManagerImpl implements ProblemManager {

    @Autowired
    private CompileProblemsDao compileProblemsDao;

    @Override
    public CompileProblems createProblem(CompileProblems problem) {
        problem.setCheckTime(DatetimeOpt.currentUtilDate());
        compileProblemsDao.saveNewObject(problem);
        return problem;
    }

    @Override
    public List<CompileProblems> listByRelationId(String applicationId, String relationId, PageDesc pageDesc) {
        return compileProblemsDao.listByRelationId(applicationId, relationId, pageDesc);
    }

    @Override
    public List<CompileProblems> listByApplicationId(String applicationId, PageDesc pageDesc) {
        return compileProblemsDao.listByApplicationId(applicationId, pageDesc);
    }

    @Override
    public CompileProblems getProblemById(String problemId) {
        return compileProblemsDao.getObjectById(problemId);
    }

    @Override
    public int deleteByRelationId(String applicationId, String relationId) {
        return compileProblemsDao.deleteByRelationId(applicationId, relationId);
    }
}
