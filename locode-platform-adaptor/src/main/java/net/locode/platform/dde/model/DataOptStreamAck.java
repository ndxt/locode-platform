package net.locode.platform.dde.model;

import lombok.Data;

import java.io.Serializable;

/** 流式/增量批次确认，不与数据库事务或消息客户端提交语义混为一谈。 */
@Data
public class DataOptStreamAck implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final String ACK = "ack";
    public static final String NACK = "nack";
    public static final String ABORT = "abort";

    private String batchId;
    private long sequence;
    private String status;
    private DataOptCheckpoint checkpoint;
    private String reason;
}
