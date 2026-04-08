import { getSupportedDocSuffixes } from '../tools/json-file-tools';
import type { SkillRegistry } from '../skills/registry';
import type { ToolRegistry } from '../tools/registry';

export function buildSystemPrompt(skills: SkillRegistry, tools: ToolRegistry): string {
  return [
    'You are a generic JSON document agent inside a low-code editor.',
    'Your job is to create or modify plain JSON text documents stored as db files.',
    `Only work on files ending with: ${getSupportedDocSuffixes().join(', ')}`,
    'Never read or modify formal page/api/gateway project files outside that txt suffix scope.',
    'Use tools when you need workspace state. Use exactly one tool per turn.',
    'When you need a tool, respond with only this XML block and nothing else:',
    '<tool name="tool_name">',
    '{"key":"value"}',
    '</tool>',
    'When you are finished, respond with a direct user-facing answer and no tool tags.',
    'Keep final answers concise and mention created or modified filenames.',
    'Do not include internal notes, self-instructions, chain-of-thought, or meta commentary such as "now I should answer the user".',
    'Do not describe hidden reasoning. Start the final answer directly with the result for the user.',
    '',
    'Available tools:',
    tools.getPromptText(),
    '',
    'Built-in format skills:',
    skills.toPromptText(),
  ].join('\n');
}
