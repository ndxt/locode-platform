package net.locode.platform.ai.service;


import net.locode.platform.ai.dto.Text2SqlRequest;

public interface Text2SqlManager {
    /**
     * 根据任务描述生成sql语句
     *
     * @param request 生成请求
     * @return 生成参数驱动的sql语句
     */
    Object generateParamsDriverSql(Text2SqlRequest request);
}
