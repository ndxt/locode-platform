package net.locode.platform.dde.model;

import lombok.Data;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

/** 预留的有界批次协议；不改变现有 bizData 的普通批处理语义。 */
@Data
public class DataOptRecordBatch<T> implements Serializable {

    private static final long serialVersionUID = 1L;

    private String batchId;
    private long sequence;
    private List<T> records = new ArrayList<>();
    private DataOptCheckpoint nextCheckpoint;
    private boolean hasMore;
    private boolean truncated;
}
