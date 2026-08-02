package net.locode.platform.dde.engine;

import net.locode.platform.dde.model.DataOptStep;

/** 核心运行时使用的可执行 API 定义。 */
public interface ExecutableOptApiInfo extends IOptApiInfo {

    DataOptStep attainDataOptStep();
}
