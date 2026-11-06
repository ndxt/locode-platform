package net.locode.platform.system.po;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.io.Serial;
import java.io.Serializable;

/** {@link LlmServiceConfig} 的联合主键：租户 + 供应商。 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class LlmServiceConfigId implements Serializable {
    @Serial
    private static final long serialVersionUID = 1L;

    private String topUnit;
    private String provider;
}
