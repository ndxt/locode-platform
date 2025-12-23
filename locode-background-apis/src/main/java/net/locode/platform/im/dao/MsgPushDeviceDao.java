package net.locode.platform.im.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.im.po.MsgPushDevice;
import org.springframework.stereotype.Repository;

import java.util.Date;
import java.util.List;

@Repository("msgPushDeviceDao")
public class MsgPushDeviceDao extends BaseDaoImpl<MsgPushDevice, JSONObject> {

    public void saveMsgPushDevice(MsgPushDevice msgPushDevice) {
        msgPushDevice.setLastActivityTime(DatetimeOpt.currentUtilDate());
        this.mergeObject(msgPushDevice);
    }

    public List<MsgPushDevice> listUserActivityDevice(String userCode, Date lastActivityTime) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("userCode", userCode,
                "lastActivityTime_ge", lastActivityTime));
    }
}
