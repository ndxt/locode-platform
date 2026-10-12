package net.locode.platform.application.dto;

import lombok.Data;
import net.locode.platform.application.po.ModuleInfo;

import java.io.Serializable;
import java.util.List;

/** Complete editable O-module catalog, including hidden menus. */
@Data
public class MenuSnapshot implements Serializable {
    private static final long serialVersionUID = 1L;

    private String applicationId;
    private String fingerprint;
    private List<ModuleInfo> modules;
}
