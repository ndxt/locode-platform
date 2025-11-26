package net.locode.platform.framework.logbook;


import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.file.TxtLogFile;

import java.util.List;
import java.util.Map;

public class TextOperationLogWriterImpl implements OperationLogWriter{


    private String optLogHomePath;

    public TextOperationLogWriterImpl(String optLogPath){
        if(optLogPath.endsWith("/") || optLogPath.endsWith("\\")){
            this.optLogHomePath = optLogPath.substring(0,optLogPath.length()-1);
        }else {
            this.optLogHomePath = optLogPath;
        }
    }

    public String getCurrentLogPath(){
        return optLogHomePath+"/D"
                +DatetimeOpt.convertDateToString(
                        DatetimeOpt.currentUtilDate(),"yyyyMMdd")+".log";
    }

    @Override
    public void save(OperationLog optLog) {
        TxtLogFile.writeLog(getCurrentLogPath(), optLog.toString(),
                true,true);
    }

    @Override
    public void save(List<OperationLog> optLogs) {
        String logFilePath = getCurrentLogPath();
        TxtLogFile logger = new TxtLogFile();
        logger.openLogFile(logFilePath);
        for(OperationLog optLog : optLogs) {
            logger.writeLog(optLog.toString(),
                true, true);
        }
        logger.closeLogFile();
    }

    @Override
    public List<OperationLog> listOptLog(String moduleId, Map<String, Object> filterMap, int startPos, int maxRows) {
        return List.of();
    }

    @Override
    public int countOptLog(String moduleId, Map<String, Object> filter) {
        return 0;
    }

    @Override
    public OperationLog getOptLogById(String logId) {
        return null;
    }

    @Override
    public JSONArray listOptLogsAsJson(String[] fields, Map<String, Object> filterMap, PageDesc pageDesc) {
        return null;
    }

    @Override
    public void deleteOptLogById(String logId) {

    }

    @Override
    public int deleteByTime(String topUnit, String beginDate) {
        return 0;
    }

    @Override
    public void deleteMany(String[] logIds) {

    }
}
