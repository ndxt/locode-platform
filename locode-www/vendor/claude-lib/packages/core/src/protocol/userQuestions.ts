export const ASK_USER_QUESTION_TOOL_NAME = 'AskUserQuestion';
export const ASK_USER_QUESTION_TOOL_CHIP_WIDTH = 12;

export interface AskUserQuestionOption {
  label: string;
  description: string;
  preview?: string;
}

export interface AskUserQuestion {
  question: string;
  header: string;
  options: AskUserQuestionOption[];
  multiSelect?: boolean;
}

export interface AskUserQuestionAnnotation {
  preview?: string;
  notes?: string;
}

export interface AskUserQuestionInput {
  questions: AskUserQuestion[];
  answers?: Record<string, string>;
  annotations?: Record<string, AskUserQuestionAnnotation>;
  metadata?: {
    source?: string;
  };
}

export interface AskUserQuestionOutput {
  questions: AskUserQuestion[];
  answers: Record<string, string>;
  annotations?: Record<string, AskUserQuestionAnnotation>;
}

export type AskUserQuestionParseResult =
  | { ok: true; input: AskUserQuestionInput }
  | { ok: false; error: string };

export function isAskUserQuestionInput(value: unknown): value is AskUserQuestionInput {
  return parseAskUserQuestionInput(value).ok;
}

export function parseAskUserQuestionInput(value: unknown): AskUserQuestionParseResult {
  if (!isRecord(value)) return { ok: false, error: 'AskUserQuestion input must be an object.' };
  const extraInputKey = findExtraKey(value, ['questions', 'answers', 'annotations', 'metadata']);
  if (extraInputKey)
    return { ok: false, error: `Unexpected AskUserQuestion field: ${extraInputKey}.` };

  const questionsValue = value.questions;
  if (!Array.isArray(questionsValue) || questionsValue.length < 1) {
    return { ok: false, error: 'AskUserQuestion requires at least one question.' };
  }

  const questionTexts = new Set<string>();
  const questions: AskUserQuestion[] = [];
  for (const [questionIndex, questionValue] of questionsValue.entries()) {
    const parsed = parseQuestion(questionValue, questionIndex);
    if (!parsed.ok) return parsed;
    if (questionTexts.has(parsed.question.question)) {
      return { ok: false, error: `Duplicate question text: ${parsed.question.question}.` };
    }
    questionTexts.add(parsed.question.question);
    questions.push(parsed.question);
  }

  const answers = parseStringRecord(value.answers, 'answers');
  if (!answers.ok) return answers;
  const annotations = parseAnnotations(value.annotations);
  if (!annotations.ok) return annotations;
  const metadata = parseMetadata(value.metadata);
  if (!metadata.ok) return metadata;

  return {
    ok: true,
    input: {
      questions,
      ...(answers.value ? { answers: answers.value } : {}),
      ...(annotations.value ? { annotations: annotations.value } : {}),
      ...(metadata.value ? { metadata: metadata.value } : {}),
    },
  };
}

function parseQuestion(
  value: unknown,
  index: number,
): { ok: true; question: AskUserQuestion } | { ok: false; error: string } {
  if (!isRecord(value)) return { ok: false, error: `Question ${index + 1} must be an object.` };
  const extraQuestionKey = findExtraKey(value, ['question', 'header', 'options', 'multiSelect']);
  if (extraQuestionKey)
    return { ok: false, error: `Unexpected question field: ${extraQuestionKey}.` };

  if (typeof value.question !== 'string' || !value.question.trim()) {
    return { ok: false, error: `Question ${index + 1} must include question text.` };
  }
  if (typeof value.header !== 'string' || !value.header.trim()) {
    return { ok: false, error: `Question ${index + 1} must include a header.` };
  }
  if (value.multiSelect !== undefined && typeof value.multiSelect !== 'boolean') {
    return { ok: false, error: `Question ${index + 1} multiSelect must be a boolean.` };
  }
  if (!Array.isArray(value.options)) {
    return { ok: false, error: `Question ${index + 1} options must be an array.` };
  }

  const labels = new Set<string>();
  const options: AskUserQuestionOption[] = [];
  for (const [optionIndex, optionValue] of value.options.entries()) {
    const parsed = parseOption(optionValue, index, optionIndex);
    if (!parsed.ok) return parsed;
    if (labels.has(parsed.option.label)) {
      return {
        ok: false,
        error: `Question ${index + 1} has duplicate option label: ${parsed.option.label}.`,
      };
    }
    labels.add(parsed.option.label);
    options.push(parsed.option);
  }

  return {
    ok: true,
    question: {
      question: value.question,
      header: value.header,
      options,
      ...(value.multiSelect !== undefined ? { multiSelect: value.multiSelect } : {}),
    },
  };
}

function parseOption(
  value: unknown,
  questionIndex: number,
  optionIndex: number,
): { ok: true; option: AskUserQuestionOption } | { ok: false; error: string } {
  if (!isRecord(value)) {
    return {
      ok: false,
      error: `Question ${questionIndex + 1} option ${optionIndex + 1} must be an object.`,
    };
  }
  const extraOptionKey = findExtraKey(value, ['label', 'description', 'preview']);
  if (extraOptionKey) return { ok: false, error: `Unexpected option field: ${extraOptionKey}.` };
  if (typeof value.label !== 'string' || !value.label.trim()) {
    return {
      ok: false,
      error: `Question ${questionIndex + 1} option ${optionIndex + 1} must include a label.`,
    };
  }
  if (typeof value.description !== 'string' || !value.description.trim()) {
    return {
      ok: false,
      error: `Question ${questionIndex + 1} option ${optionIndex + 1} must include a description.`,
    };
  }
  if (value.preview !== undefined && typeof value.preview !== 'string') {
    return {
      ok: false,
      error: `Question ${questionIndex + 1} option ${optionIndex + 1} preview must be a string.`,
    };
  }
  return {
    ok: true,
    option: {
      label: value.label,
      description: value.description,
      ...(value.preview !== undefined ? { preview: value.preview } : {}),
    },
  };
}

function parseStringRecord(
  value: unknown,
  name: string,
): { ok: true; value?: Record<string, string> } | { ok: false; error: string } {
  if (value === undefined) return { ok: true };
  if (!isRecord(value)) return { ok: false, error: `AskUserQuestion ${name} must be an object.` };
  const record: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') {
      return { ok: false, error: `AskUserQuestion ${name}.${key} must be a string.` };
    }
    record[key] = entry;
  }
  return { ok: true, value: record };
}

function parseAnnotations(
  value: unknown,
): { ok: true; value?: Record<string, AskUserQuestionAnnotation> } | { ok: false; error: string } {
  if (value === undefined) return { ok: true };
  if (!isRecord(value))
    return { ok: false, error: 'AskUserQuestion annotations must be an object.' };
  const annotations: Record<string, AskUserQuestionAnnotation> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!isRecord(entry)) {
      return { ok: false, error: `AskUserQuestion annotations.${key} must be an object.` };
    }
    const extraAnnotationKey = findExtraKey(entry, ['preview', 'notes']);
    if (extraAnnotationKey) {
      return {
        ok: false,
        error: `Unexpected annotation field: ${extraAnnotationKey}.`,
      };
    }
    if (entry.preview !== undefined && typeof entry.preview !== 'string') {
      return { ok: false, error: `AskUserQuestion annotations.${key}.preview must be a string.` };
    }
    if (entry.notes !== undefined && typeof entry.notes !== 'string') {
      return { ok: false, error: `AskUserQuestion annotations.${key}.notes must be a string.` };
    }
    annotations[key] = {
      ...(entry.preview !== undefined ? { preview: entry.preview } : {}),
      ...(entry.notes !== undefined ? { notes: entry.notes } : {}),
    };
  }
  return { ok: true, value: annotations };
}

function parseMetadata(
  value: unknown,
): { ok: true; value?: AskUserQuestionInput['metadata'] } | { ok: false; error: string } {
  if (value === undefined) return { ok: true };
  if (!isRecord(value)) return { ok: false, error: 'AskUserQuestion metadata must be an object.' };
  const extraMetadataKey = findExtraKey(value, ['source']);
  if (extraMetadataKey)
    return { ok: false, error: `Unexpected metadata field: ${extraMetadataKey}.` };
  if (value.source !== undefined && typeof value.source !== 'string') {
    return { ok: false, error: 'AskUserQuestion metadata.source must be a string.' };
  }
  return {
    ok: true,
    value: value.source !== undefined ? { source: value.source } : {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function findExtraKey(record: Record<string, unknown>, allowed: string[]): string | undefined {
  const allowedSet = new Set(allowed);
  return Object.keys(record).find((key) => !allowedSet.has(key));
}
