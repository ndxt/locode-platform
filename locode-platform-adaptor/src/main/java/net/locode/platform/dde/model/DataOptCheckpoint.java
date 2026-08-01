package net.locode.platform.dde.model;

import lombok.Data;

import java.io.Serializable;

/** 项目侧可持久化的增量检查点，不由平台自动建表。 */
@Data
public class DataOptCheckpoint implements Serializable {

    private static final long serialVersionUID = 1L;

    private String streamId;
    private String token;
    private long sequence;
    private long version;
}
