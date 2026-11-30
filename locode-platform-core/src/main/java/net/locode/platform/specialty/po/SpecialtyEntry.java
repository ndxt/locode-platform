package net.locode.platform.specialty.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.io.Serializable;

@Getter
@Setter
@Entity
@Table(name = "F_SPECIALTY_ENTRY")
@Schema(title = "知识当前版本")
public class SpecialtyEntry implements Serializable {
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "ENTRY_ID", length = 96)
    private String entryId;

    @Column(name = "HEAD_VERSION", length = 32)
    private String headVersion;

    @Column(name = "PUBLISH_SEQ")
    private Long publishSeq;

    @Column(name = "PUBLISH_ITEM_NO")
    private Integer publishItemNo;

    @Column(name = "WITHDRAW_SEQ")
    private Long withdrawSeq;

    @Column(name = "CONTENT_HASH", length = 32)
    private byte[] contentHash;
}
