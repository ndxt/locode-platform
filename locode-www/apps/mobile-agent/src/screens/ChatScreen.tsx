import { mobileText, displayMobileMessage, type MobileMessage } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n/core';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { buildMobileSocketUrl } from '../api';
import { colors, sharedStyles } from '../styles';
import type {
  ChatScreenProps,
  MobileAgentSnapshot,
  MobileSocketCommand,
  PermissionDecision,
  PermissionRequestEvent,
  ServerSocketMessage,
  TimelineItem,
} from '../types';

type ConnectionState = 'connecting' | 'connected' | 'offline' | 'closed';

interface AskQuestion {
  question: string;
  header?: string;
  multiSelect?: boolean;
  options: Array<{ label: string; description?: string }>;
}

const EMPTY_SNAPSHOT: MobileAgentSnapshot = {
  projectId: '',
  sessionId: '',
  sessionTitle: '',
  items: [],
  running: false,
  canSend: false,
};

export function ChatScreen({ route }: ChatScreenProps) {
  useCurrentLocale();
  const { claim } = route.params;
  const [snapshot, setSnapshot] = useState<MobileAgentSnapshot>({
    ...EMPTY_SNAPSHOT,
    projectId: claim.projectId,
    sessionId: claim.sessionId,
    sessionTitle: claim.sessionTitle,
  });
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [composer, setComposer] = useState('');
  const [error, setError] = useState<string | MobileMessage>('');
  const [questionAnswers, setQuestionAnswers] = useState<Record<string, string>>({});
  const socketRef = useRef<WebSocket | undefined>(undefined);
  const closedRef = useRef(false);
  const pendingPermission = snapshot.pendingPermission;
  const askQuestions = useMemo(
    () => parseAskQuestions(pendingPermission?.input),
    [pendingPermission?.input],
  );
  const connected = connectionState === 'connected';
  const canSend = connected && snapshot.canSend && composer.trim().length > 0;

  useEffect(() => {
    setQuestionAnswers({});
  }, [pendingPermission?.requestId]);

  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    function connect() {
      setConnectionState('connecting');
      const socket = new WebSocket(buildMobileSocketUrl(claim));
      socketRef.current = socket;
      socket.onopen = () => {
        setConnectionState('connected');
        setError('');
      };
      socket.onmessage = (event) => handleSocketMessage(event.data);
      socket.onerror = () => setError({ key: 'socketError' });
      socket.onclose = () => {
        if (closedRef.current) return;
        setConnectionState('offline');
        reconnectTimer = setTimeout(connect, 1600);
      };
    }

    connect();
    return () => {
      closedRef.current = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socketRef.current?.close();
    };
  }, [claim]);

  function handleSocketMessage(value: unknown) {
    const message = parseSocketMessage(value);
    if (!message) return;
    if (message.type === 'snapshot') {
      setSnapshot(message.snapshot);
      return;
    }
    if (message.type === 'snapshot_patch') {
      if (message.snapshot) setSnapshot(message.snapshot);
      return;
    }
    if (message.type === 'error') {
      setError(message.message);
      return;
    }
    if (message.type === 'host_offline' || message.type === 'pairing_expired') {
      closedRef.current = true;
      setConnectionState('closed');
      setError(message.reason ?? { key: 'desktopExpired' });
      socketRef.current?.close();
    }
  }

  function sendCommand(command: MobileSocketCommand) {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError({ key: 'desktopDisconnected' });
      return;
    }
    socket.send(JSON.stringify(command));
  }

  function sendText() {
    const text = composer.trim();
    if (!text) return;
    sendCommand({ type: 'send_text', text });
    setComposer('');
  }

  function resolvePermission(decision: PermissionDecision) {
    if (!pendingPermission) return;
    sendCommand({
      type: 'resolve_permission',
      requestId: pendingPermission.requestId,
      decision,
    });
  }

  function submitQuestionAnswers() {
    if (!pendingPermission || askQuestions.length === 0) return;
    const answers: Record<string, string> = {};
    for (const question of askQuestions) {
      const answer = questionAnswers[question.question]?.trim();
      if (answer) answers[question.question] = answer;
    }
    const updatedInput = isRecord(pendingPermission.input)
      ? { ...pendingPermission.input, answers }
      : pendingPermission.input;
    resolvePermission({ behavior: 'allow', updatedInput });
  }

  return (
    <View style={sharedStyles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.sessionTitle}>
            {snapshot.sessionTitle || mobileText('currentChat')}
          </Text>
          <Text style={styles.sessionMeta}>
            {snapshot.projectId} / {snapshot.sessionId}
          </Text>
        </View>
        <ConnectionBadge state={connectionState} running={snapshot.running} />
      </View>
      {error && (
        <Text style={[sharedStyles.error, styles.banner]}>{displayMobileMessage(error)}</Text>
      )}
      <ScrollView style={styles.messages} contentContainerStyle={styles.messagesContent}>
        {snapshot.items.length === 0 ? (
          <View style={[sharedStyles.panel, styles.empty]}>
            <Text style={sharedStyles.subtitle}>{mobileText('waitingForChat')}</Text>
          </View>
        ) : (
          snapshot.items.map((item) => <TimelineCard key={item.id} item={item} />)
        )}
        {pendingPermission && (
          <PermissionCard
            permission={pendingPermission}
            questions={askQuestions}
            answers={questionAnswers}
            onAnswerChange={(question, answer) =>
              setQuestionAnswers((current) => ({ ...current, [question]: answer }))
            }
            onAllow={() => resolvePermission({ behavior: 'allow' })}
            onDeny={() => resolvePermission({ behavior: 'deny', message: 'Denied from mobile.' })}
            onSubmitAnswers={submitQuestionAnswers}
          />
        )}
      </ScrollView>
      <View style={styles.composer}>
        {snapshot.running && (
          <TouchableOpacity
            style={[sharedStyles.secondaryButton, styles.stopButton]}
            onPress={() => sendCommand({ type: 'stop_run' })}
          >
            <Text style={[sharedStyles.secondaryButtonText, styles.stopText]}>
              {mobileText('stop')}
            </Text>
          </TouchableOpacity>
        )}
        <TextInput
          style={[sharedStyles.input, styles.composerInput]}
          value={composer}
          multiline
          editable={connected && snapshot.canSend}
          placeholder={
            connected ? mobileText('replyPlaceholder') : mobileText('connectionPlaceholder')
          }
          placeholderTextColor="#9b9288"
          onChangeText={setComposer}
        />
        <TouchableOpacity
          style={[sharedStyles.button, styles.sendButton, !canSend ? styles.disabled : undefined]}
          disabled={!canSend}
          onPress={sendText}
        >
          <Text style={sharedStyles.buttonText}>{mobileText('send')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function ConnectionBadge({ state, running }: { state: ConnectionState; running: boolean }) {
  useCurrentLocale();
  const label =
    state === 'connected'
      ? running
        ? mobileText('running')
        : mobileText('connected')
      : state === 'connecting'
        ? mobileText('connecting')
        : state === 'offline'
          ? mobileText('reconnecting')
          : mobileText('disconnected');
  return (
    <View style={styles.badge}>
      {state === 'connecting' || state === 'offline' ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : null}
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

function TimelineCard({ item }: { item: TimelineItem }) {
  useCurrentLocale();
  const accent =
    item.type === 'assistant'
      ? colors.primary
      : item.type === 'runtime_error'
        ? colors.danger
        : item.type === 'user'
          ? colors.primaryDark
          : colors.border;
  return (
    <View style={[styles.card, { borderLeftColor: accent }]}>
      <Text style={styles.cardLabel}>{labelForItem(item)}</Text>
      <Text style={styles.cardText}>{textForItem(item)}</Text>
    </View>
  );
}

function PermissionCard({
  permission,
  questions,
  answers,
  onAnswerChange,
  onAllow,
  onDeny,
  onSubmitAnswers,
}: {
  permission: PermissionRequestEvent;
  questions: AskQuestion[];
  answers: Record<string, string>;
  onAnswerChange(question: string, answer: string): void;
  onAllow(): void;
  onDeny(): void;
  onSubmitAnswers(): void;
}) {
  useCurrentLocale();
  const hasQuestions = questions.length > 0;
  const canSubmitQuestions = hasQuestions && questions.every((q) => answers[q.question]?.trim());
  return (
    <View style={[sharedStyles.panel, styles.permission]}>
      <Text style={styles.permissionTitle}>
        {hasQuestions ? mobileText('answersNeeded') : mobileText('confirmationNeeded')}
      </Text>
      {!hasQuestions && (
        <>
          <Text style={styles.permissionMessage}>
            {permission.message || permission.toolName || mobileText('desktopConfirmation')}
          </Text>
          <Text style={styles.permissionInput}>{formatUnknown(permission.input)}</Text>
        </>
      )}
      {hasQuestions &&
        questions.map((question) => (
          <View key={question.question} style={styles.question}>
            <Text style={styles.questionTitle}>{question.question}</Text>
            {question.options.map((option) => (
              <TouchableOpacity
                key={option.label}
                style={[
                  styles.option,
                  answers[question.question] === option.label ? styles.optionSelected : undefined,
                ]}
                onPress={() => onAnswerChange(question.question, option.label)}
              >
                <Text style={styles.optionLabel}>{option.label}</Text>
                {option.description ? (
                  <Text style={sharedStyles.subtitle}>{option.description}</Text>
                ) : null}
              </TouchableOpacity>
            ))}
            <TextInput
              style={[sharedStyles.input, styles.questionInput]}
              value={answers[question.question] ?? ''}
              placeholder={mobileText('customAnswer')}
              placeholderTextColor="#9b9288"
              onChangeText={(value) => onAnswerChange(question.question, value)}
            />
          </View>
        ))}
      <View style={styles.permissionActions}>
        {hasQuestions ? (
          <TouchableOpacity
            style={[sharedStyles.button, !canSubmitQuestions ? styles.disabled : undefined]}
            disabled={!canSubmitQuestions}
            onPress={onSubmitAnswers}
          >
            <Text style={sharedStyles.buttonText}>{mobileText('submitAnswers')}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={sharedStyles.button} onPress={onAllow}>
            <Text style={sharedStyles.buttonText}>{mobileText('allowOnce')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={sharedStyles.secondaryButton} onPress={onDeny}>
          <Text style={[sharedStyles.secondaryButtonText, styles.denyText]}>
            {mobileText('deny')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function parseAskQuestions(input: unknown): AskQuestion[] {
  if (!isRecord(input) || !Array.isArray(input.questions)) return [];
  return input.questions.flatMap((rawQuestion) => {
    if (!isRecord(rawQuestion) || typeof rawQuestion.question !== 'string') return [];
    const options = Array.isArray(rawQuestion.options)
      ? rawQuestion.options.flatMap((rawOption) => {
          if (!isRecord(rawOption) || typeof rawOption.label !== 'string') return [];
          return [
            {
              label: rawOption.label,
              ...(typeof rawOption.description === 'string'
                ? { description: rawOption.description }
                : {}),
            },
          ];
        })
      : [];
    return [
      {
        question: rawQuestion.question,
        ...(typeof rawQuestion.header === 'string' ? { header: rawQuestion.header } : {}),
        ...(typeof rawQuestion.multiSelect === 'boolean'
          ? { multiSelect: rawQuestion.multiSelect }
          : {}),
        options,
      },
    ];
  });
}

function labelForItem(item: TimelineItem): string {
  switch (item.type) {
    case 'user':
      return mobileText('me');
    case 'assistant':
      return 'AI';
    case 'thinking':
      return mobileText('thinking');
    case 'tool':
      return mobileText('toolLabel', { name: String(item.toolName ?? '') });
    case 'permission':
      return mobileText('confirmation');
    case 'system':
      return mobileText('system');
    case 'runtime_error':
      return mobileText('error');
    case 'result':
      return mobileText('result');
    default:
      return String(item.type);
  }
}

function textForItem(item: TimelineItem): string {
  if (item.type === 'user' || item.type === 'assistant' || item.type === 'thinking') {
    return readString(item, 'text');
  }
  if (item.type === 'tool') {
    return `${item.status}\n${formatUnknown(item.input)}`;
  }
  if (item.type === 'permission') {
    return `${item.message}\n${formatUnknown(item.input)}`;
  }
  if (item.type === 'system') {
    return [item.title, item.detail].filter(Boolean).join('\n');
  }
  if (item.type === 'runtime_error') {
    return readString(item, 'message');
  }
  if (item.type === 'result') {
    return readString(item, 'text');
  }
  return formatUnknown(item);
}

function readString(record: object, key: string): string {
  const value = (record as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : '';
}

function formatUnknown(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2).slice(0, 1200);
  } catch {
    return String(value);
  }
}

function parseSocketMessage(value: unknown): ServerSocketMessage | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) && typeof parsed.type === 'string'
      ? (parsed as ServerSocketMessage)
      : undefined;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.panel,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  sessionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  sessionMeta: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 11,
  },
  badge: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    backgroundColor: '#ffffff',
    paddingHorizontal: 10,
  },
  badgeText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  banner: {
    borderBottomWidth: 1,
    borderBottomColor: '#efd4cf',
    backgroundColor: '#fff4f1',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  messages: {
    flex: 1,
  },
  messagesContent: {
    gap: 10,
    padding: 14,
  },
  empty: {
    alignItems: 'center',
  },
  card: {
    borderLeftWidth: 3,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.panel,
    padding: 12,
  },
  cardLabel: {
    marginBottom: 6,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  cardText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  permission: {
    gap: 10,
    borderColor: '#dec59d',
    backgroundColor: '#fff9ed',
  },
  permissionTitle: {
    color: colors.warning,
    fontSize: 15,
    fontWeight: '800',
  },
  permissionMessage: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  permissionInput: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  permissionActions: {
    flexDirection: 'row',
    gap: 8,
  },
  question: {
    gap: 8,
  },
  questionTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    padding: 10,
  },
  optionSelected: {
    borderColor: colors.primary,
    backgroundColor: '#eef7f2',
  },
  optionLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  questionInput: {
    minHeight: 40,
  },
  denyText: {
    color: colors.danger,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.panel,
    padding: 10,
  },
  composerInput: {
    flex: 1,
    maxHeight: 110,
    paddingTop: 10,
  },
  sendButton: {
    minWidth: 64,
  },
  stopButton: {
    minWidth: 54,
  },
  stopText: {
    color: colors.danger,
  },
  disabled: {
    backgroundColor: '#a4b8af',
  },
});
