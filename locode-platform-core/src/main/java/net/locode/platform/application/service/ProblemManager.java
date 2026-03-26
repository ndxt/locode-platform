package net.locode.platform.application.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.CompileProblems;

import java.util.List;

public interface ProblemManager {

    /**
     * 新建编译问题
     */
    CompileProblems createProblem(CompileProblems problem);

    /**
     * 根据关联对象ID查询问题列表
     */
    List<CompileProblems> listByRelationId(String applicationId, String relationId, PageDesc pageDesc);

    /**
     * 根据应用ID查询问题列表
     */
    List<CompileProblems> listByApplicationId(String applicationId, PageDesc pageDesc);

    /**
     * 查询问题详情
     */
    CompileProblems getProblemById(String problemId);

    /**
     * 删除某一个对象相关的所有问题
     */
    int deleteByRelationId(String applicationId, String relationId);
}
