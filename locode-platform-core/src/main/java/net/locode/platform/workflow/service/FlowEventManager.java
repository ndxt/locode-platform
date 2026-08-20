package net.locode.platform.workflow.service;

import net.locode.platform.workflow.po.FlowEventInfo;

import java.util.List;

public interface FlowEventManager {
    /**
     * 获取所有的未处理事件，用于定时任务
     * @param maxRows 最大行数
     * @return 待处理的任务
     */
    List<FlowEventInfo> listEventForOpt(int maxRows);

    FlowEventInfo getEventByFlowEvent(String flowInstId, String eventName);

    void saveNewEvent(FlowEventInfo event);

    void updateEvent(FlowEventInfo event);

    /**
     * 乐观认领待处理事件（独立事务提交，保证集群并发下认领即时生效）。
     *
     * @param event 待认领的事件
     * @return 认领行数，0 表示已被其他实例认领
     */
    int claimEvent(FlowEventInfo event);

    /**
     * 恢复认领超时（处理实例崩溃遗留 P 状态）的事件为待处理。
     *
     * @param staleBefore 认领时间早于该时刻的将被复位
     * @return 复位行数
     */
    int recoverStaleClaims(java.util.Date staleBefore);
}
