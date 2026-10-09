import type {
  IssueClass,
  IssueComposeDraft,
  IssueDraft,
  IssueTemplateAnswers,
  IssueTemplateId,
  StandardIssueTemplateId,
} from './types';

export const ISSUE_COMPOSE_DRAFT_VERSION = 2 as const;

export interface IssueTemplateField {
  id: string;
  label: string;
  aliases?: string[];
  description: string;
  placeholder: string;
  guidance: string;
  recommended: boolean;
  initialValue?: string;
}

export interface IssueTemplateDefinition {
  id: StandardIssueTemplateId;
  version: number;
  name: string;
  composeTitle: string;
  summary: string;
  scenario: string;
  taskClass: IssueClass;
  systemLabel: string;
  fields: IssueTemplateField[];
}

const SUPPLEMENTAL_FIELD: IssueTemplateField = {
  id: 'supplemental',
  label: '补充材料（选填）',
  description: '补充截图、日志以及相关页面或接口。',
  placeholder: '可选',
  guidance: '可直接粘贴截图、日志，并使用 @页面 / @接口',
  recommended: false,
};

export const ISSUE_TEMPLATES: Record<StandardIssueTemplateId, IssueTemplateDefinition> = {
  bug: {
    id: 'bug',
    version: 2,
    name: 'Bug 报告',
    composeTitle: '新建 Bug',
    summary: '报告可复现的缺陷或异常行为',
    scenario: '适用于页面报错、功能异常、数据错误和兼容性问题。',
    taskClass: 'B',
    systemLabel: 'bug',
    fields: [
      {
        id: 'problem',
        label: '问题描述',
        description: '清楚说明发生了什么，以及问题影响。',
        placeholder: '请描述问题现象、影响范围和发生频率',
        guidance: '简要说明问题发生的位置、表现、影响范围和发生频率',
        recommended: true,
      },
      {
        id: 'steps',
        label: '复现步骤',
        description: '提供其他人可以重复执行的步骤。',
        placeholder: '1. 打开…\n2. 点击…\n3. 观察到…',
        guidance: '请按顺序写出能够稳定重现问题的操作',
        recommended: true,
        initialValue: '1.\n2.\n3.',
      },
      {
        id: 'expected',
        label: '预期结果',
        aliases: ['期望结果'],
        description: '说明正常情况下应该出现的结果。',
        placeholder: '应该…',
        guidance: '说明正常情况下应该出现什么结果',
        recommended: true,
      },
      {
        id: 'actual',
        label: '实际结果',
        description: '说明当前实际出现的结果。',
        placeholder: '实际却…',
        guidance: '说明当前实际出现的结果，可在这里直接粘贴截图',
        recommended: true,
      },
      {
        id: 'environment',
        label: '环境信息（选填）',
        aliases: ['环境信息'],
        description: '浏览器、设备、版本、账号或部署环境等。',
        placeholder: '例如：Chrome 126 / Windows 11 / 测试环境',
        guidance: '浏览器、设备、应用版本、账号或数据条件',
        recommended: false,
      },
    ],
  },
  feature: {
    id: 'feature',
    version: 1,
    name: '功能需求',
    composeTitle: '新建功能需求',
    summary: '提出新能力或现有能力的改进建议',
    scenario: '适用于产品需求、体验优化和业务能力扩展。',
    taskClass: 'F',
    systemLabel: 'feature',
    fields: [
      {
        id: 'background',
        label: '背景与问题',
        description: '说明需求产生的背景和当前痛点。',
        placeholder: '当前用户在…场景下遇到…',
        guidance: '说明需求产生的背景、使用场景和当前痛点',
        recommended: true,
      },
      {
        id: 'value',
        label: '目标与价值',
        description: '说明期望达成的目标和业务价值。',
        placeholder: '希望通过该能力实现…',
        guidance: '说明期望达成的目标、用户价值或业务价值',
        recommended: true,
      },
      {
        id: 'requirement',
        label: '需求说明',
        description: '描述主要流程、规则和边界。',
        placeholder: '请按场景或流程描述具体需求',
        guidance: '按场景或流程描述主要功能、规则和边界',
        recommended: true,
      },
      {
        id: 'acceptance',
        label: '验收标准',
        description: '列出可验证、可判定完成的标准。',
        placeholder: '- [ ] 当…时，系统应…',
        guidance: '列出可以验证和判定需求完成的标准',
        recommended: true,
        initialValue: '- [ ]',
      },
      {
        id: 'outOfScope',
        label: '不在本期范围（选填）',
        aliases: ['不在本期范围'],
        description: '明确本次需求不处理的内容。',
        placeholder: '可选',
        guidance: '明确本次需求不会处理的内容',
        recommended: false,
      },
      {
        id: 'dependencies',
        label: '依赖条件（选填）',
        aliases: ['依赖条件'],
        description: '列出依赖的页面、接口、数据或外部协作。',
        placeholder: '可选',
        guidance: '列出依赖的页面、接口、数据或外部协作',
        recommended: false,
      },
    ],
  },
  task: {
    id: 'task',
    version: 1,
    name: '研发任务',
    composeTitle: '新建研发任务',
    summary: '拆解和跟踪明确的研发工作',
    scenario: '适用于技术改造、开发事项、验证任务和交付工作。',
    taskClass: 'T',
    systemLabel: 'task',
    fields: [
      {
        id: 'goal',
        label: '任务目标',
        description: '说明任务要解决的问题和最终目标。',
        placeholder: '本任务需要完成…',
        guidance: '说明任务要解决的问题和最终目标',
        recommended: true,
      },
      {
        id: 'work',
        label: '工作内容',
        description: '列出主要实施内容和技术要点。',
        placeholder: '1. …\n2. …',
        guidance: '列出主要实施内容、技术要点和必要步骤',
        recommended: true,
        initialValue: '1.\n2.',
      },
      {
        id: 'deliverables',
        label: '交付物',
        description: '列出代码、文档、配置或验证结果等交付物。',
        placeholder: '- 代码变更\n- 测试结果',
        guidance: '列出代码、文档、配置或验证结果等交付物',
        recommended: true,
      },
      {
        id: 'acceptance',
        label: '验收标准',
        description: '定义任务完成的可验证标准。',
        placeholder: '- [ ] …',
        guidance: '列出可以验证和判定任务完成的标准',
        recommended: true,
        initialValue: '- [ ]',
      },
      {
        id: 'dependencies',
        label: '依赖条件（选填）',
        aliases: ['依赖条件'],
        description: '列出前置任务、资源或协作依赖。',
        placeholder: '可选',
        guidance: '列出前置任务、资源或协作依赖',
        recommended: false,
      },
      {
        id: 'risks',
        label: '风险说明（选填）',
        aliases: ['风险说明'],
        description: '说明可能影响进度或质量的风险。',
        placeholder: '可选',
        guidance: '说明可能影响进度或质量的风险',
        recommended: false,
      },
    ],
  },
};

export function isIssueTemplateId(value: unknown): value is IssueTemplateId {
  return value === 'bug' || value === 'feature' || value === 'task' || value === 'blank';
}

export function isStandardIssueTemplateId(value: unknown): value is StandardIssueTemplateId {
  return value === 'bug' || value === 'feature' || value === 'task';
}

export function templateIdForClass(taskClass: IssueClass): StandardIssueTemplateId {
  if (taskClass === 'B') return 'bug';
  if (taskClass === 'F') return 'feature';
  return 'task';
}

export function createEmptyTemplateAnswers(templateId?: IssueTemplateId): IssueTemplateAnswers {
  if (!isStandardIssueTemplateId(templateId)) return {};
  return Object.fromEntries([
    ...ISSUE_TEMPLATES[templateId].fields.map((field) => [field.id, '']),
    [SUPPLEMENTAL_FIELD.id, ''],
  ]);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSection(markdown: string, labels: string[]): string | undefined {
  const alternatives = labels.map(escapeRegExp).join('|');
  const matcher = new RegExp(
    `(?:^|\\n)##\\s*(?:${alternatives})\\s*(?:\\n|$)([\\s\\S]*?)(?=\\n##\\s+|$)`,
    'i',
  );
  return matcher.exec(markdown)?.[1];
}

export function normalizeTemplateSectionContent(value: string): string {
  return value
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*\d+[.)、]\s*(?:\.{3}|…)?\s*$/gm, '')
    .replace(/^\s*[-*+]\s*(?:\[[ xX]?\]\s*)?(?:\.{3}|…)?\s*$/gm, '')
    .trim();
}

export function getMissingTemplateFields(
  templateId: StandardIssueTemplateId,
  markdown: string,
): IssueTemplateField[] {
  return ISSUE_TEMPLATES[templateId].fields.filter((field) => {
    if (!field.recommended) return false;
    const section = extractSection(markdown, [field.label, ...(field.aliases ?? [])]);
    return !section || !normalizeTemplateSectionContent(section);
  });
}

function sectionMarkdown(field: IssueTemplateField, value?: string): string {
  const content = value?.trim() || field.initialValue || `<!-- ${field.guidance} -->`;
  const guidance = field.initialValue ? `<!-- ${field.guidance} -->\n\n` : '';
  return `## ${field.label}\n\n${guidance}${content}`;
}

export function serializeIssueTemplate(
  templateId: StandardIssueTemplateId,
  answers: IssueTemplateAnswers = {},
  options: { relatedResources?: string } = {},
): string {
  const template = ISSUE_TEMPLATES[templateId];
  const sections = template.fields.map((field) => sectionMarkdown(field, answers[field.id]));
  const relatedResources = options.relatedResources?.trim();
  if (relatedResources) sections.push(`## 关联资源\n\n${relatedResources}`);
  sections.push(sectionMarkdown(SUPPLEMENTAL_FIELD, answers.supplemental));
  return `<!-- locode-issue-template:${templateId}@${template.version} -->\n\n${sections.join('\n\n')}`;
}

export function createIssueTemplateMarkdown(
  templateId: StandardIssueTemplateId,
  options: { relatedResources?: string } = {},
): string {
  return serializeIssueTemplate(templateId, {}, options);
}

function isIssueDraft(value: unknown): value is IssueDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<IssueDraft>;
  return (
    typeof draft.taskTitle === 'string' &&
    typeof draft.taskContent === 'string' &&
    (draft.taskClass === 'B' || draft.taskClass === 'F' || draft.taskClass === 'T')
  );
}

function templateVersion(templateId?: IssueTemplateId): number {
  return isStandardIssueTemplateId(templateId) ? ISSUE_TEMPLATES[templateId].version : 1;
}

export function createIssueComposeDraft(
  issueDraft: IssueDraft,
  templateId?: IssueTemplateId,
  options: { relatedResources?: string } = {},
): IssueComposeDraft {
  const taskContent =
    isStandardIssueTemplateId(templateId) && !issueDraft.taskContent.trim()
      ? createIssueTemplateMarkdown(templateId, options)
      : issueDraft.taskContent;
  return {
    version: ISSUE_COMPOSE_DRAFT_VERSION,
    ...(templateId ? { templateId } : {}),
    templateVersion: templateVersion(templateId),
    issueDraft: {
      ...issueDraft,
      taskContent,
      ...(templateId ? { issueTemplateId: templateId } : {}),
    },
  };
}

function shouldPreferFallback(
  candidateTemplateId: IssueTemplateId | undefined,
  fallback: IssueComposeDraft,
  preferFallbackTemplate: boolean,
): boolean {
  return Boolean(
    preferFallbackTemplate && fallback.templateId && candidateTemplateId !== fallback.templateId,
  );
}

export function restoreIssueComposeDraft(
  value: unknown,
  fallback: IssueComposeDraft,
  options: { preferFallbackTemplate?: boolean } = {},
): IssueComposeDraft {
  if (value && typeof value === 'object') {
    const candidate = value as {
      version?: number;
      templateId?: IssueTemplateId;
      templateVersion?: number;
      answers?: IssueTemplateAnswers;
      issueDraft?: IssueDraft;
    };
    if (
      candidate.version === ISSUE_COMPOSE_DRAFT_VERSION &&
      (candidate.templateId === undefined || isIssueTemplateId(candidate.templateId)) &&
      isIssueDraft(candidate.issueDraft)
    ) {
      if (
        shouldPreferFallback(
          candidate.templateId,
          fallback,
          Boolean(options.preferFallbackTemplate),
        )
      ) {
        return fallback;
      }
      return {
        version: ISSUE_COMPOSE_DRAFT_VERSION,
        ...(candidate.templateId ? { templateId: candidate.templateId } : {}),
        templateVersion: templateVersion(candidate.templateId),
        issueDraft: candidate.issueDraft,
      };
    }
    if (
      candidate.version === 1 &&
      (candidate.templateId === undefined || isIssueTemplateId(candidate.templateId)) &&
      isIssueDraft(candidate.issueDraft) &&
      candidate.answers &&
      typeof candidate.answers === 'object'
    ) {
      if (
        shouldPreferFallback(
          candidate.templateId,
          fallback,
          Boolean(options.preferFallbackTemplate),
        )
      ) {
        return fallback;
      }
      const nextTemplateId = candidate.templateId;
      const relatedResources = extractSection(fallback.issueDraft.taskContent, ['关联资源']);
      const taskContent = isStandardIssueTemplateId(nextTemplateId)
        ? serializeIssueTemplate(nextTemplateId, candidate.answers, {
            ...(relatedResources ? { relatedResources: relatedResources.trim() } : {}),
          })
        : candidate.issueDraft.taskContent;
      return createIssueComposeDraft({ ...candidate.issueDraft, taskContent }, nextTemplateId);
    }
    if (isIssueDraft(value)) {
      const nextTemplateId = templateIdForClass(value.taskClass);
      if (shouldPreferFallback(nextTemplateId, fallback, Boolean(options.preferFallbackTemplate))) {
        return fallback;
      }
      const answers = createEmptyTemplateAnswers(nextTemplateId);
      const firstField = ISSUE_TEMPLATES[nextTemplateId].fields[0];
      if (firstField) answers[firstField.id] = value.taskContent;
      return createIssueComposeDraft(
        {
          ...value,
          taskContent: serializeIssueTemplate(nextTemplateId, answers),
          issueTemplateId: nextTemplateId,
        },
        nextTemplateId,
      );
    }
  }
  return fallback;
}

export function hasIssueTemplateContent(
  issueDraft: IssueDraft,
  templateId?: IssueTemplateId,
): boolean {
  if (issueDraft.taskTitle.trim()) return true;
  if (!isStandardIssueTemplateId(templateId)) return Boolean(issueDraft.taskContent.trim());
  const content = normalizeTemplateSectionContent(
    issueDraft.taskContent
      .replace(/^\s*<!--\s*locode-issue-template:[^>]+-->\s*/m, '')
      .replace(/^\s*#{1,6}\s+.*$/gm, ''),
  );
  return Boolean(content);
}
