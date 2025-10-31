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
}
