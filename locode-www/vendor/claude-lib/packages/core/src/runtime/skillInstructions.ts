import type { RuntimeMessage } from '../protocol/events.js';
import type { LoadedSkill } from '../protocol/skills.js';

export function skillInstructionMetadata(
  skill: LoadedSkill,
  args?: string,
): Record<string, unknown> {
  return {
    runtime: 'skill',
    skill: skill.name,
    isMeta: true,
    // Do not infer invocation arguments from legacy messages or expanded prose.
    skillInvocationKey: JSON.stringify([
      skill.name,
      skill.version ?? null,
      skill.source ?? null,
      skill.loadedFrom ?? null,
      args ?? null,
    ]),
  };
}

/** Check retained instructions, never a session-wide "loaded" flag or summary. */
export function hasSkillInstructions(
  messages: readonly RuntimeMessage[],
  skill: LoadedSkill,
  args?: string,
  pendingMessages: readonly RuntimeMessage[] = [],
): boolean {
  const message =
    latestSkillMessage(pendingMessages, skill.name) ?? latestSkillMessage(messages, skill.name);
  // A -> B -> A must reapply A: an older match cannot override newer instructions.
  return (
    message !== undefined &&
    message.content === skill.content &&
    message.metadata?.skillInvocationKey ===
      skillInstructionMetadata(skill, args).skillInvocationKey
  );
}

function latestSkillMessage(
  messages: readonly RuntimeMessage[],
  name: string,
): RuntimeMessage | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (
      message.role !== 'user' ||
      message.metadata?.runtime !== 'skill' ||
      message.metadata.skill !== name
    ) {
      continue;
    }
    return message;
  }
  return undefined;
}
