import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTranslation } from '@shenbi/i18n';
import { CheckCircle2, MessagesSquare, Send, XCircle } from 'lucide-react';
import {
  parseAskUserQuestionInput,
  type AskUserQuestion,
  type AskUserQuestionAnnotation,
  type AskUserQuestionInput,
  type PermissionDecision,
} from '@local/claude-code-agent-runtime/browser';

const MARKDOWN_PLUGINS = [remarkGfm];
const OTHER_VALUE = '__ask_user_question_other__';

interface AskUserQuestionPanelProps {
  input: unknown;
  active: boolean;
  decision?: PermissionDecision;
  onResolvePermission(decision: PermissionDecision): void;
}

export function AskUserQuestionPanel({
  input,
  active,
  decision,
  onResolvePermission,
}: AskUserQuestionPanelProps) {
  const { t } = useTranslation('agentChat');
  const parsed = useMemo(() => parseAskUserQuestionInput(input), [input]);
  const [singleAnswers, setSingleAnswers] = useState<Record<string, string>>({});
  const [multiAnswers, setMultiAnswers] = useState<Record<string, string[]>>({});
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [previewFocus, setPreviewFocus] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});

  if (!parsed.ok) {
    return (
      <div className="ask-question-invalid">
        <p>{parsed.error}</p>
        {active && (
          <button
            className="secondary-button"
            type="button"
            onClick={() => onResolvePermission({ behavior: 'deny', message: parsed.error })}
          >
            <XCircle size={14} />
            {t('permissions.deny')}
          </button>
        )}
      </div>
    );
  }

  if (!active) return <AskUserQuestionResolvedSummary input={parsed.input} decision={decision} />;

  const snapshot = buildAskUserQuestionAnswers({
    input: parsed.input,
    singleAnswers,
    multiAnswers,
    customAnswers,
    notes,
  });
  const canSubmit = parsed.input.questions.every((question) =>
    snapshot.answers[question.question]?.trim(),
  );

  return (
    <div className="ask-question-panel">
      <div className="ask-question-list">
        {parsed.input.questions.map((question, index) => (
          <AskQuestionEditor
            key={question.question}
            question={question}
            index={index}
            total={parsed.input.questions.length}
            singleValue={singleAnswers[question.question]}
            multiValues={multiAnswers[question.question] ?? []}
            customValue={customAnswers[question.question] ?? ''}
            focusedPreviewLabel={previewFocus[question.question]}
            notesValue={notes[question.question] ?? ''}
            onSingleChange={(value) =>
              setSingleAnswers((prev) => ({ ...prev, [question.question]: value }))
            }
            onMultiChange={(values) =>
              setMultiAnswers((prev) => ({ ...prev, [question.question]: values }))
            }
            onCustomChange={(value) =>
              setCustomAnswers((prev) => ({ ...prev, [question.question]: value }))
            }
            onPreviewFocus={(label) =>
              setPreviewFocus((prev) => ({ ...prev, [question.question]: label }))
            }
            onNotesChange={(value) => setNotes((prev) => ({ ...prev, [question.question]: value }))}
          />
        ))}
      </div>
      <div className="ask-question-actions">
        <button
          className="secondary-button"
          type="button"
          onClick={() =>
            onResolvePermission({
              behavior: 'deny',
              message: buildAskUserQuestionClarificationMessage(parsed.input, snapshot.answers),
            })
          }
        >
          <MessagesSquare size={14} />
          {t('permissions.chatAboutThis')}
        </button>
        <button
          className="secondary-button danger-button"
          type="button"
          onClick={() =>
            onResolvePermission({
              behavior: 'deny',
              message: t('permissions.declinedQuestionMessage'),
            })
          }
        >
          <XCircle size={14} />
          {t('permissions.cancel')}
        </button>
        <button
          className="primary-button"
          type="button"
          disabled={!canSubmit}
          onClick={() =>
            onResolvePermission({
              behavior: 'allow',
              updatedInput: buildAskUserQuestionUpdatedInput(
                parsed.input,
                snapshot.answers,
                snapshot.annotations,
              ),
            })
          }
        >
          <Send size={14} />
          {t('permissions.submitAnswers')}
        </button>
      </div>
    </div>
  );
}

function AskQuestionEditor({
  question,
  index,
  total,
  singleValue,
  multiValues,
  customValue,
  focusedPreviewLabel,
  notesValue,
  onSingleChange,
  onMultiChange,
  onCustomChange,
  onPreviewFocus,
  onNotesChange,
}: {
  question: AskUserQuestion;
  index: number;
  total: number;
  singleValue?: string;
  multiValues: string[];
  customValue: string;
  focusedPreviewLabel?: string;
  notesValue: string;
  onSingleChange(value: string): void;
  onMultiChange(values: string[]): void;
  onCustomChange(value: string): void;
  onPreviewFocus(label: string): void;
  onNotesChange(value: string): void;
}) {
  const { t } = useTranslation('agentChat');
  const hasPreview = !question.multiSelect && question.options.some((option) => option.preview);
  const previewOption = getPreviewOption(question, focusedPreviewLabel, singleValue);
  const supportsOther = !hasPreview;
  const selectedSingle = singleValue ?? '';
  const selectedMulti = new Set(multiValues);

  function toggleMulti(value: string) {
    const next = selectedMulti.has(value)
      ? multiValues.filter((item) => item !== value)
      : [...multiValues, value];
    onMultiChange(next);
  }

  return (
    <section className="ask-question-item">
      <div className="ask-question-header">
        <span className="ask-question-chip">{question.header}</span>
        <strong>{question.question}</strong>
        {total > 1 && (
          <small>
            {index + 1}/{total}
          </small>
        )}
      </div>
      <div className={hasPreview ? 'ask-question-preview-layout' : 'ask-question-option-stack'}>
        <div className="ask-question-options">
          {question.options.map((option) => {
            const selected = question.multiSelect
              ? selectedMulti.has(option.label)
              : selectedSingle === option.label;
            return (
              <label
                key={option.label}
                className={selected ? 'ask-question-option selected' : 'ask-question-option'}
                onMouseEnter={() => onPreviewFocus(option.label)}
                onFocus={() => onPreviewFocus(option.label)}
              >
                <input
                  type={question.multiSelect ? 'checkbox' : 'radio'}
                  name={`ask_${question.question}`}
                  checked={selected}
                  onChange={() =>
                    question.multiSelect ? toggleMulti(option.label) : onSingleChange(option.label)
                  }
                />
                <span className="ask-question-option-main">
                  <span className="ask-question-option-label">{option.label}</span>
                  <span className="ask-question-option-description">{option.description}</span>
                </span>
              </label>
            );
          })}
          {supportsOther && (
            <label
              className={
                isOtherSelected(question, selectedSingle, selectedMulti)
                  ? 'ask-question-option selected'
                  : 'ask-question-option'
              }
            >
              <input
                type={question.multiSelect ? 'checkbox' : 'radio'}
                name={`ask_${question.question}`}
                checked={isOtherSelected(question, selectedSingle, selectedMulti)}
                onChange={() =>
                  question.multiSelect ? toggleMulti(OTHER_VALUE) : onSingleChange(OTHER_VALUE)
                }
              />
              <span className="ask-question-option-main">
                <span className="ask-question-option-label">{t('permissions.other')}</span>
                <span className="ask-question-option-description">
                  {t('permissions.customAnswerDescription')}
                </span>
              </span>
            </label>
          )}
          {supportsOther && isOtherSelected(question, selectedSingle, selectedMulti) && (
            <input
              className="ask-question-custom"
              value={customValue}
              placeholder={t('permissions.customAnswer')}
              onChange={(event) => onCustomChange(event.currentTarget.value)}
            />
          )}
        </div>
        {hasPreview && (
          <aside className="ask-question-preview">
            <div className="ask-question-preview-title">
              <CheckCircle2 size={14} />
              <span>{previewOption?.label ?? t('permissions.preview')}</span>
            </div>
            <div className="ask-question-preview-body">
              <ReactMarkdown remarkPlugins={MARKDOWN_PLUGINS}>
                {previewOption?.preview ?? ''}
              </ReactMarkdown>
            </div>
            <textarea
              className="ask-question-notes"
              value={notesValue}
              placeholder={t('permissions.choiceNotes')}
              onChange={(event) => onNotesChange(event.currentTarget.value)}
            />
          </aside>
        )}
      </div>
    </section>
  );
}

function AskUserQuestionResolvedSummary({
  input,
  decision,
}: {
  input: AskUserQuestionInput;
  decision?: PermissionDecision;
}) {
  const { t } = useTranslation('agentChat');
  const answeredInput =
    decision?.behavior === 'allow' && decision.updatedInput !== undefined
      ? parseAskUserQuestionInput(decision.updatedInput)
      : { ok: true as const, input };
  const answers = answeredInput.ok ? (answeredInput.input.answers ?? {}) : {};
  const answerRows = input.questions.flatMap((question) => {
    const answer = answers[question.question];
    return answer ? [{ question: question.question, answer }] : [];
  });

  if (decision?.behavior === 'deny') {
    return <p className="ask-question-resolved">{t('permissions.questionsDeclined')}</p>;
  }
  if (answerRows.length === 0) {
    return <p className="ask-question-resolved">{t('permissions.noAnswerRecorded')}</p>;
  }
  return (
    <div className="ask-question-resolved">
      {answerRows.map((row) => (
        <div className="ask-question-answer-row" key={row.question}>
          <span>{row.question}</span>
          <strong>{row.answer}</strong>
        </div>
      ))}
    </div>
  );
}

export function buildAskUserQuestionUpdatedInput(
  input: AskUserQuestionInput,
  answers: Record<string, string>,
  annotations: Record<string, AskUserQuestionAnnotation>,
): AskUserQuestionInput {
  return {
    ...input,
    answers,
    ...(Object.keys(annotations).length > 0 ? { annotations } : {}),
  };
}

export function buildAskUserQuestionClarificationMessage(
  input: AskUserQuestionInput,
  answers: Record<string, string> = {},
): string {
  const lines = input.questions.map((question) => {
    const answer = answers[question.question];
    return answer
      ? `- ${question.question}\n  Current answer: ${answer}`
      : `- ${question.question}`;
  });
  return [
    'The user wants to clarify these questions.',
    'This means they may have additional information, context or questions for you.',
    'Take their response into account and then reformulate the questions if appropriate.',
    'Start by asking them what they would like to clarify.',
    '',
    'Questions asked:',
    ...lines,
  ].join('\n');
}

function buildAskUserQuestionAnswers({
  input,
  singleAnswers,
  multiAnswers,
  customAnswers,
  notes,
}: {
  input: AskUserQuestionInput;
  singleAnswers: Record<string, string>;
  multiAnswers: Record<string, string[]>;
  customAnswers: Record<string, string>;
  notes: Record<string, string>;
}): {
  answers: Record<string, string>;
  annotations: Record<string, AskUserQuestionAnnotation>;
} {
  const answers: Record<string, string> = {};
  const annotations: Record<string, AskUserQuestionAnnotation> = {};

  for (const question of input.questions) {
    const answer = question.multiSelect
      ? buildMultiAnswer(
          question,
          multiAnswers[question.question] ?? [],
          customAnswers[question.question],
        )
      : buildSingleAnswer(singleAnswers[question.question], customAnswers[question.question]);
    if (answer) answers[question.question] = answer;

    const selectedOption = question.options.find(
      (option) => option.label === singleAnswers[question.question],
    );
    const annotation: AskUserQuestionAnnotation = {
      ...(selectedOption?.preview ? { preview: selectedOption.preview } : {}),
      ...(notes[question.question]?.trim() ? { notes: notes[question.question].trim() } : {}),
    };
    if (Object.keys(annotation).length > 0) annotations[question.question] = annotation;
  }

  return { answers, annotations };
}

function buildSingleAnswer(value: string | undefined, custom: string | undefined): string {
  if (!value) return '';
  if (value === OTHER_VALUE) return custom?.trim() ?? '';
  return value;
}

function buildMultiAnswer(
  question: AskUserQuestion,
  values: string[],
  custom: string | undefined,
): string {
  const labels = values
    .filter((value) => value !== OTHER_VALUE)
    .filter((value) => question.options.some((option) => option.label === value));
  const customAnswer = values.includes(OTHER_VALUE) ? custom?.trim() : '';
  return [...labels, ...(customAnswer ? [customAnswer] : [])].join(', ');
}

function getPreviewOption(
  question: AskUserQuestion,
  focusedPreviewLabel: string | undefined,
  selectedValue: string | undefined,
) {
  const candidates = [focusedPreviewLabel, selectedValue];
  for (const label of candidates) {
    const option = question.options.find((item) => item.label === label && item.preview);
    if (option) return option;
  }
  return question.options.find((option) => option.preview);
}

function isOtherSelected(
  question: AskUserQuestion,
  singleValue: string,
  multiValues: Set<string>,
): boolean {
  return question.multiSelect ? multiValues.has(OTHER_VALUE) : singleValue === OTHER_VALUE;
}
