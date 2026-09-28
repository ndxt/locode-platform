package net.locode.platform.resource.po;

import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.*;
import lombok.Data;
import java.util.Date;

/** Complete, successfully inspected structural facts absent from runtime metadata. */
@Data
@Entity
@Table(name = "F_META_TABLE_BASELINE")
public class MetaTableBaseline {
    @Id @Column(name = "TABLE_ID") private String tableId;
    @Column(name = "SERVICE_ID") private String serviceId;
    @Column(name = "TABLE_NAME") private String tableName;
    @Basic(fetch = FetchType.LAZY) @Column(name = "BASELINE_JSON") private JSONObject baselineJson;
    @Column(name = "BASELINE_HASH") private String baselineHash;
    @Column(name = "CAPTURE_TIME") private Date captureTime;
    @Column(name = "CAPTURE_USER") private String captureUser;
}
