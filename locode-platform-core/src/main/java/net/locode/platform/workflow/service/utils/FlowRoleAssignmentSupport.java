package net.locode.platform.workflow.service.utils;

import org.apache.commons.lang3.StringUtils;

import java.util.Collection;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.Function;

/**
 * 办件角色成员差量合并算法的共享实现。
 *
 * <p>{@code FlowTeamService.assignFlowWorkTeam}（用户集合）与 {@code FlowOrganizeService.assignFlowOrganize}
 * （机构集合）的指派逻辑逐字同构：删除不在期望集合中的已有记录、跳过库中已存在的成员、
 * 保存新成员。两个服务保持独立的领域边界（人 vs 机构），仅共享本算法。</p>
 */
public final class FlowRoleAssignmentSupport {

    private FlowRoleAssignmentSupport() {
    }

    /**
     * 按期望成员集合对已有记录做差量合并：已有记录中不在期望集合内的删除；
     * 期望成员中库内不存在的经 {@code saver} 落库；空白成员代码忽略。
     *
     * @param existing     库中已有记录（可为 null，视为空）
     * @param desiredCodes 期望的成员代码集合
     * @param codeGetter   从已有记录取成员代码
     * @param deleter      删除一条已有记录
     * @param saver        按成员代码构造并保存新记录（指派时间等上下文由调用方闭包捕获）
     * @param <E>          记录 PO 类型（FlowWorkTeam / FlowOrganize）
     */
    public static <E> void applyDeltaMerge(List<E> existing, Collection<String> desiredCodes,
                                           Function<E, String> codeGetter,
                                           Consumer<E> deleter,
                                           Consumer<String> saver) {
        if (existing != null) {
            for (E entity : existing) {
                if (!desiredCodes.contains(codeGetter.apply(entity))) {
                    deleter.accept(entity);
                }
            }
        }
        for (String code : desiredCodes) {
            if (StringUtils.isBlank(code)) {
                continue;
            }
            boolean inDb = false;
            if (existing != null) {
                for (E entity : existing) {
                    if (code.equals(codeGetter.apply(entity))) {
                        inDb = true;
                        break;
                    }
                }
            }
            if (!inDb) {
                saver.accept(code);
            }
        }
    }
}
