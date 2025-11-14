package net.locode.platform.dde.service;

import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;

import java.util.Date;

public interface OptApiInfoManager {

    OptApiInfo getOptApiInfo(String optApiId);

    Date getApiPublishTime(String optApiId);

    OptApiDraft getOptApiDraft(String optApiId);
}
