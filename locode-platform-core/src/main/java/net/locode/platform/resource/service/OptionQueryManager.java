package net.locode.platform.resource.service;

import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.dictionary.OptionItem;
import net.locode.platform.resource.dto.OptionQueryRequest;

public interface OptionQueryManager {

    PageQueryResult<OptionItem> queryOptions(String topUnit, String localLang,
                                              OptionQueryRequest queryRequest);
}
