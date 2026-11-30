package net.locode.platform.specialty.po;

import com.alibaba.fastjson2.JSONObject;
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
@Table(name = "F_SPECIALTY_CONTROL")
@Schema(title = "目录与索引控制")
public class SpecialtyControl implements Serializable {
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "CONTROL_KEY", length = 160)
    private String controlKey;

    @Column(name = "CONTROL_VALUE")
    private JSONObject controlValue;
}
