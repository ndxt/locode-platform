package net.locode.platform.resource.service;

import com.centit.support.common.LeftRightPair;

public interface TranslateColumn {

    LeftRightPair<String, String> translateLabel(String labelName);
}
