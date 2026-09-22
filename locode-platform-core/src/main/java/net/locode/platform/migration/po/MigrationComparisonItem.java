package net.locode.platform.migration.po;

import jakarta.persistence.*;
import lombok.Data;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_MIGRATION_COMPARISON_ITEM")
public class MigrationComparisonItem implements Serializable {
    private static final long serialVersionUID = 1L;
    @Id
    @Column(name = "ID")
    private String id;

    @Column(name = "APPLICATION_ID")
    private String applicationId;

    @Column(name = "TOP_UNIT")
    private String topUnit;

    @Column(name = "PARENT_ID")
    private String parentId;

    @Column(name = "RECORD_KEY")
    private String recordKey;

    @Column(name = "STATE")
    private String state;

    @Column(name = "VERSION")
    private Long version;

    @Column(name = "PAYLOAD")
    private String payload;

    @Column(name = "CREATE_TIME")
    private Date createTime;

    @Column(name = "LAST_UPDATE_TIME")
    private Date lastUpdateTime;
}
