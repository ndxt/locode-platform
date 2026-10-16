import { randomUUID } from '../../runtime/ids.js';
import {
  ASK_USER_QUESTION_TOOL_NAME,
  type AskUserQuestionAnnotation,
  type AskUserQuestionInput,
  type AskUserQuestionOutput,
  parseAskUserQuestionInput,
} from '../../protocol/userQuestions.js';
import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

const ASK_USER_QUESTION_TOOL_PROMPT = [
  'Use this tool when you need to ask the user questions during execution.',
  'Use it to gather preferences or requirements, clarify ambiguous instructions, get implementation decisions, or offer direction choices.',
  'Reuse existing user answers and authorization; do not ask again about ordinary choices the user has already delegated to you.',
  'When an unresolved user decision is required, call this tool instead of listing choices only in ordinary text, and wait for the answer before dependent actions. Silence is not a selection.',
  'Provide 1 to 4 concise questions. Each question must have a short header and 2 to 4 mutually exclusive options unless multiSelect is true.',
  'Users can always provide a custom answer through the UI, so do not add an "Other" option yourself.',
  'If an option is recommended, put it first and end its label with "(Recommended)".',
  'Set multiSelect to true when the user may need to pick more than one answer.',
  'For concrete artifacts, an option may include a markdown preview such as an ASCII mockup, code snippet, diagram, or config example.',
  'Use previews only when they help the user evaluate a concrete choice. Do not use previews for simple preference questions.',
  'Do not use preview options with multiSelect questions.',
  'In plan mode, use this to clarify requirements or compare implementation approaches before finalizing the plan.',
  'Do not use this for plan approval. Use ExitPlanMode for plan approval, and do not refer to a hidden plan in the question text.',
].join(' ');

export function createAskUserQuestionTool(): RuntimeTool {
  return {
    name: ASK_USER_QUESTION_TOOL_NAME,
    description: ASK_USER_QUESTION_TOOL_PROMPT,
    inputSchema: {
      type: 'object',
      properties: {
        questions: {
          type: 'array',
          minItems: 1,
          maxItems: 4,
          items: {
            type: 'object',
            properties: {
              question: { type: 'string' },
              header: {
                type: 'string',
                description: 'Short label for the question. Keep it within 12 display characters.',
              },
              options: {
                type: 'array',
                minItems: 2,
                maxItems: 4,
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    description: { type: 'string' },
                    preview: {
                      type: 'string',
                      description: 'Optional markdown preview for a concrete choice.',
                    },
                  },
                  required: ['label', 'description'],
                  additionalProperties: false,
                },
              },
              multiSelect: { type: 'boolean' },
            },
            required: ['question', 'header', 'options'],
            additionalProperties: false,
          },
        },
        answers: {
          type: 'object',
          additionalProperties: { type: 'string' },
        },
        annotations: {
          type: 'object',
          additionalProperties: {
            type: 'object',
            properties: {
              preview: { type: 'string' },
              notes: { type: 'string' },
            },
            additionalProperties: false,
          },
        },
        metadata: {
          type: 'object',
          properties: {
            source: { type: 'string' },
          },
          additionalProperties: false,
        },
      },
      required: ['questions'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = parseAskUserQuestionInput(input);
      if (!parsed.ok) return toolError(parsed.error);

      const decision = yield* context.services.permissionChannel.request({
        requestId: randomUUID(),
        toolUseId: context.toolUseId,
        toolName: ASK_USER_QUESTION_TOOL_NAME,
        input: parsed.input,
        message: 'Answer questions?',
        agentId: context.agentId,
        forceAsk: true,
      });

      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User declined to answer questions.');
      }
      if (decision.behavior !== 'allow') {
        return toolError('AskUserQuestion only supports allow or deny permission decisions.');
      }

      let answeredInput = parsed.input;
      if (decision.updatedInput !== undefined) {
        const updated = parseAskUserQuestionInput(decision.updatedInput);
        if (!updated.ok) return toolError(updated.error);
        answeredInput = updated.input;
      }
      return toolResultFromInput(answeredInput);
    },
  };
}

function toolResultFromInput(input: AskUserQuestionInput) {
  const output: AskUserQuestionOutput = {
    questions: input.questions,
    answers: input.answers ?? {},
    ...(input.annotations ? { annotations: input.annotations } : {}),
  };
  return toolResult(formatAskUserQuestionResult(output), output);
}

function formatAskUserQuestionResult(output: AskUserQuestionOutput): string {
  const blocks = output.questions.flatMap((question) => {
    const answer = output.answers[question.question]?.trim();
    if (!answer) return [];
    const annotation = output.annotations?.[question.question];
    return [formatAnswerBlock(question.question, answer, annotation)];
  });

  if (blocks.length === 0) {
    return 'User did not provide any answers. Continue with the available context.';
  }

  return [
    'User has answered your questions:',
    blocks.join('\n\n'),
    '',
    "You can now continue with the user's answers in mind.",
  ].join('\n');
}

function formatAnswerBlock(
  question: string,
  answer: string,
  annotation: AskUserQuestionAnnotation | undefined,
): string {
  const lines = [`- ${JSON.stringify(question)}=${JSON.stringify(answer)}`];
  if (annotation?.preview) {
    lines.push('  selected preview:');
    for (const line of annotation.preview.split('\n')) lines.push(`  ${line}`);
  }
  if (annotation?.notes?.trim()) lines.push(`  user notes: ${annotation.notes.trim()}`);
  return lines.join('\n');
}
