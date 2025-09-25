package net.locode.platform.framework.userunitengine;

/**
 * 用于构建计算权限引擎的上下文环境
 *
 */
public interface UserUnitFilterCalcContextFactory {
    UserUnitFilterCalcContext createCalcContext(String topUnit);
}
