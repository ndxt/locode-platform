package net.locode.platform.system.dto;

/** passwordChanged=true 时不能再使用旧密码重试，退出失败需单独提示。 */
public record PasswordChangeResult(boolean passwordChanged, boolean logoutCompleted) {
}
