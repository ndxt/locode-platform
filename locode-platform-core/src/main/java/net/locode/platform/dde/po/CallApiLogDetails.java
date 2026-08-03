package net.locode.platform.dde.po;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.annotation.ESField;
import com.centit.search.annotation.ESType;
import com.centit.search.document.ESDocument;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.Date;
import java.util.List;

@Data
@ESType(indexName = "call_api_log_details", shards = 5)
public class CallApiLogDetails implements ESDocument {

    //和CallApiLog 是一对一的关系，避免 查询列表时返回的内容过多单独用一个索引记录
    @ESField(type = "keyword")
    private String logId;

    @ESField(type = "keyword")
    private String optApiId;

    @ESField(type = "date")
    @Schema(title =  "执行开始时间")
    private Date runBeginTime;

    @ESField(type = "text", index = false)
    private List<CallApiLogDetail> detailLogs;

    @Override
    public String obtainDocumentId() {
        return this.logId;
    }

    @Override
    public JSONObject toJSONObject() {
        JSONObject jsonObject = new JSONObject();// JSON.toJSON(this);
        jsonObject.put("logId", this.logId);
        jsonObject.put("optApiId", this.optApiId);
        // 与 CallApiLog 一致，date 字段以 epoch_millis 写入 ES，避免 ES date 解析失败
        jsonObject.put("runBeginTime", this.runBeginTime == null ? null : this.runBeginTime.getTime());
        jsonObject.put("detailLogs", JSON.toJSONString(detailLogs));
        return jsonObject;
    }
}
