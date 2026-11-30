import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCurrentLocale } from '@shenbi/i18n/core';
import type { Message } from '@shenbi/im/types';
import { getMessageKey, getMessageTimestamp } from '@shenbi/im/message-utils';
import type { ChatRoutes } from './screens';
import { openAttachment, pickAttachment, uploadAttachment, type PickedFile } from './attachments';
import { useShellSession } from '../session';
import { useChatFile, useNativeIm } from './provider';
import {
  formatSize,
  messageSummary,
  newHistory,
  parseFile,
  targetKey,
  type FilePayload,
} from './model';
import { errorMessage } from './session';
import { chatText } from './strings';
import { Avatar, Header, Notice, s } from './ui';

const emojis = [
  '😀',
  '😁',
  '😊',
  '😍',
  '🥳',
  '😎',
  '🤔',
  '😅',
  '🥹',
  '😭',
  '😮',
  '👍',
  '👏',
  '🙏',
  '💪',
  '❤️',
  '🌹',
  '🎉',
  '✅',
  '☕',
  '🤝',
  '🚀',
  '💯',
  '✨',
];
export function ConversationScreen(props: NativeStackScreenProps<ChatRoutes, 'Conversation'>) {
  return <ConversationContent key={targetKey(props.route.params.target)} {...props} />;
}
function ConversationContent({
  route,
  navigation,
}: NativeStackScreenProps<ChatRoutes, 'Conversation'>) {
  useCurrentLocale();
  const { target } = route.params;
  const { session, state, request } = useNativeIm();
  const { settings } = useShellSession();
  const insets = useSafeAreaInsets();
  const key = targetKey(target),
    history = state.histories[key] || newHistory();
  const draft = state.drafts[key] || '';
  const list = useRef<FlatList<Message>>(null);
  const atLatest = useRef(true);
  const [newMessages, setNewMessages] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const [tray, setTray] = useState<'emoji' | 'more'>();
  const [uploading, setUploading] = useState(false);
  const [attachment, setAttachment] = useState<{ payload: FilePayload; image: boolean }>();
  const picked = useRef<{ file: PickedFile; image: boolean } | undefined>(undefined);
  const uploadLock = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboard(true);
      setTray(undefined);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  useFocusEffect(
    useCallback(() => {
      session.setActive(target);
      return () => session.setActive();
    }, [session, target.id, target.type]),
  );
  const newest = history.items[history.items.length - 1];
  const newestKey = newest ? getMessageKey(newest) : '';
  const previous = useRef(newestKey);
  useEffect(() => {
    if (newestKey !== previous.current) {
      if (atLatest.current || newest?.sender === state.userCode) {
        requestAnimationFrame(() => list.current?.scrollToOffset({ offset: 0, animated: true }));
      } else setNewMessages(true);
    }
    previous.current = newestKey;
  }, [newestKey, newest?.sender, state.userCode]);
  const title =
    target.type === 'group'
      ? state.groups.find((group) => group.groupId === target.id)?.groupName || target.title
      : target.title;
  async function sendAttachment(image: boolean, retry = false) {
    if (uploadLock.current) return;
    uploadLock.current = true;
    setUploading(true);
    session.setError();
    try {
      let uploaded = retry ? attachment : undefined;
      if (!uploaded) {
        const file = retry && picked.current ? picked.current.file : await pickAttachment(image);
        if (!file || !live.current) return;
        picked.current = { file, image };
        const payload = await uploadAttachment(
          request,
          file,
          settings?.applicationId || '',
          state.topUnit,
        );
        uploaded = { payload, image };
        if (!live.current) return;
        setAttachment(uploaded);
      }
      // A system picker briefly backgrounds the app. Wait for its one foreground connection.
      if (!(await session.waitUntilConnected())) {
        if (live.current) session.setError(chatText('offlineSend'));
        return;
      }
      if (!live.current) return;
      const content = uploaded.image ? uploaded.payload.url : JSON.stringify(uploaded.payload);
      if (session.send(target, content, uploaded.image ? 'image' : 'file')) {
        picked.current = undefined;
        if (live.current) {
          setAttachment(undefined);
          setTray(undefined);
        }
      }
    } catch (error) {
      if (live.current) session.setError(errorMessage(error));
    } finally {
      uploadLock.current = false;
      if (live.current) setUploading(false);
    }
  }
  function showTray(value: 'emoji' | 'more') {
    Keyboard.dismiss();
    setTray((current) => (current === value ? undefined : value));
  }
  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[s.screen, { backgroundColor: '#F3F5FA' }]}
    >
      <Header
        title={title}
        subtitle={chatText(state.status)}
        back={() => navigation.popTo('Chats')}
        onAction={() =>
          target.type === 'group'
            ? navigation.navigate('Group', { groupId: target.id })
            : navigation.navigate('Contact', {
                contact: state.contacts.find((contact) => contact.userCode === target.id) || {
                  userCode: target.id,
                  userName: target.title,
                },
              })
        }
        actionLabel={chatText(target.type === 'group' ? 'groupInfo' : 'contactInfo')}
      />
      <Notice
        message={history.error || state.error}
        retry={() => {
          session.setError();
          void session.loadHistory(target);
          session.reconnect();
        }}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          ref={list}
          data={[...history.items].reverse()}
          inverted
          keyExtractor={getMessageKey}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, flexGrow: 1 }}
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onScroll={(event) => {
            atLatest.current = event.nativeEvent.contentOffset.y < 100;
            if (atLatest.current) setNewMessages(false);
          }}
          scrollEventThrottle={100}
          onEndReachedThreshold={0.2}
          onEndReached={() => {
            void session.loadHistory(target, true);
          }}
          ListFooterComponent={
            <View style={{ padding: 16, alignItems: 'center' }}>
              {history.loading ? (
                <ActivityIndicator color="#3758F5" />
              ) : (
                <Text style={s.timestamp}>
                  {history.hasMore && history.items.length
                    ? chatText('loadMore')
                    : chatText('noHistory')}
                </Text>
              )}
            </View>
          }
          renderItem={({ item, index }) => {
            const older = history.items[history.items.length - index - 2];
            const timestamp = getMessageTimestamp(item) || 0;
            const showTime = !older || timestamp - (getMessageTimestamp(older) || 0) > 300000;
            return (
              <View>
                {showTime ? (
                  <Text style={c.time}>
                    {new Date(timestamp).toLocaleString([], {
                      month: 'numeric',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                  </Text>
                ) : null}
                <MessageBubble
                  message={item}
                  group={target.type === 'group'}
                  onRetry={() => {
                    void session.retry(target, item);
                  }}
                />
              </View>
            );
          }}
        />
        {newMessages ? (
          <Pressable
            style={c.newMessages}
            onPress={() => {
              list.current?.scrollToOffset({ offset: 0, animated: true });
              setNewMessages(false);
            }}
          >
            <Text style={s.link}>↓ {chatText('newMessages')}</Text>
          </Pressable>
        ) : null}
        {uploading || attachment || picked.current ? (
          <View style={c.upload}>
            {uploading ? <ActivityIndicator size="small" color="#3758F5" /> : null}
            <Text numberOfLines={1} style={[s.rowSubtitle, { flex: 1 }]}>
              {attachment?.payload.name || picked.current?.file.name || chatText('loading')}
            </Text>
            {!uploading ? (
              <>
                <Pressable
                  onPress={() => {
                    void sendAttachment(attachment?.image ?? picked.current?.image ?? false, true);
                  }}
                >
                  <Text style={s.link}>{chatText('retry')}</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setAttachment(undefined);
                    picked.current = undefined;
                  }}
                >
                  <Text style={s.rowSubtitle}>×</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        ) : null}
        <View
          style={[
            c.composer,
            { paddingBottom: keyboard || tray ? 12 : Math.max(insets.bottom, 12) },
          ]}
        >
          <Pressable
            accessibilityLabel={chatText('emoji')}
            accessibilityRole="button"
            onPress={() => showTray('emoji')}
            style={c.tool}
          >
            <Text style={c.toolGlyph}>☺︎</Text>
          </Pressable>
          <TextInput
            multiline
            value={draft}
            onChangeText={(value) => {
              if (Array.from(value).length > 4000) {
                session.setError(chatText('textLimit'));
                return;
              }
              session.setDraft(target, value);
            }}
            maxLength={8000}
            placeholder={chatText('compose')}
            placeholderTextColor="#A0A8B7"
            style={c.input}
            accessibilityLabel={chatText('compose')}
            onFocus={() => setTray(undefined)}
          />
          {draft.trim() ? (
            <Pressable
              disabled={state.status !== 'connected'}
              accessibilityRole="button"
              accessibilityLabel={chatText('send')}
              onPress={() => session.send(target, draft.trim())}
              style={[c.send, state.status !== 'connected' && { opacity: 0.4 }]}
            >
              <Text style={c.sendText}>{chatText('send')}</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={chatText('more')}
              onPress={() => showTray('more')}
              style={c.tool}
            >
              <Text style={c.toolGlyph}>⊕</Text>
            </Pressable>
          )}
        </View>
        {tray ? (
          <View
            style={{
              backgroundColor: '#F8F9FD',
              paddingBottom: Math.max(insets.bottom, 14),
              borderTopWidth: 1,
              borderTopColor: '#ECEFF5',
            }}
          >
            {tray === 'emoji' ? (
              <View style={c.emojis}>
                {emojis.map((emoji) => (
                  <Pressable
                    key={emoji}
                    style={c.emoji}
                    accessibilityRole="button"
                    accessibilityLabel={emoji}
                    onPress={() => {
                      if (Array.from(draft).length < 4000) session.setDraft(target, draft + emoji);
                      else session.setError(chatText('textLimit'));
                    }}
                  >
                    <Text style={{ fontSize: 28 }}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <View style={c.attachments}>
                {(
                  [
                    ['▧', 'album', true],
                    ['▤', 'document', false],
                  ] as const
                ).map(([glyph, label, image]) => (
                  <Pressable
                    key={label}
                    disabled={uploading || state.status !== 'connected'}
                    onPress={() => {
                      void sendAttachment(image);
                    }}
                    accessibilityRole="button"
                    style={c.attachmentButton}
                  >
                    <View style={c.attachmentIcon}>
                      <Text style={{ color: '#6580CD', fontSize: 30 }}>{glyph}</Text>
                    </View>
                    <Text style={s.rowSubtitle}>{chatText(label)}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
function MessageBubble({
  message,
  group,
  onRetry,
}: {
  message: Message;
  group: boolean;
  onRetry: () => void;
}) {
  const { state } = useNativeIm();
  const mine = message.sender === state.userCode;
  const person = state.contacts.find((contact) => contact.userCode === message.sender);
  const name = person?.userName || message.senderName || message.sender || '';
  return (
    <View style={[c.messageRow, mine && { flexDirection: 'row-reverse' }]}>
      <Avatar name={name} id={message.sender} size={36} />
      <View style={{ maxWidth: '76%', alignItems: mine ? 'flex-end' : 'flex-start', gap: 5 }}>
        {group && !mine ? <Text style={c.sender}>{name}</Text> : null}
        {message.contentType === 'image' ? (
          <ImageMessage message={message} />
        ) : message.contentType === 'file' ? (
          <FileMessage message={message} />
        ) : (
          <View style={[c.bubble, mine && c.mine]}>
            <Text selectable style={[c.messageText, mine && { color: '#FFFFFF' }]}>
              {messageSummary(message)}
            </Text>
          </View>
        )}
        {mine ? (
          message.failed ? (
            <Pressable accessibilityRole="button" onPress={onRetry}>
              <Text style={c.failed}>{chatText('unconfirmed')}</Text>
            </Pressable>
          ) : (
            <Text style={c.delivery}>
              {chatText(
                message.pending ? 'sending' : !group && message.msgState === 'R' ? 'read' : 'sent',
              )}
            </Text>
          )
        ) : null}
      </View>
    </View>
  );
}
function ImageMessage({ message }: { message: Message }) {
  const [preview, setPreview] = useState(false),
    [failed, setFailed] = useState(false);
  const payload = parseFile(message);
  const source = useChatFile(payload.url, payload.fileId);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={chatText('album')}
        onPress={() => {
          setFailed(false);
          setPreview(true);
        }}
      >
        <View style={c.imageBox}>
          {failed ? (
            <Text style={s.rowSubtitle}>{chatText('loadFailed')}</Text>
          ) : (
            <Image
              source={source}
              style={c.image}
              resizeMode="cover"
              onError={() => setFailed(true)}
            />
          )}
        </View>
      </Pressable>
      <Modal
        visible={preview}
        transparent
        onRequestClose={() => setPreview(false)}
        animationType="fade"
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#101525' }}>
          <Pressable
            style={{ padding: 24, alignSelf: 'flex-end' }}
            accessibilityRole="button"
            accessibilityLabel={chatText('close')}
            onPress={() => setPreview(false)}
          >
            <Text style={{ fontSize: 28, color: '#FFFFFF' }}>×</Text>
          </Pressable>
          <Image source={source} style={{ flex: 1, width: '100%' }} resizeMode="contain" />
        </SafeAreaView>
      </Modal>
    </>
  );
}
function FileMessage({ message }: { message: Message }) {
  const { baseUrl, token, session } = useNativeIm();
  const [busy, setBusy] = useState(false);
  const payload = parseFile(message);
  async function open() {
    if (busy) return;
    setBusy(true);
    session.setError();
    try {
      await openAttachment(baseUrl, token(), payload);
    } catch (error) {
      session.setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={chatText('openFile')}
      onPress={() => {
        void open();
      }}
      style={c.file}
    >
      <View style={c.fileIcon}>
        {busy ? (
          <ActivityIndicator color="#5273DD" />
        ) : (
          <Text style={{ fontSize: 27, color: '#5273DD' }}>▤</Text>
        )}
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        <Text numberOfLines={2} style={[s.rowTitle, { fontSize: 14 }]}>
          {payload.name}
        </Text>
        <Text style={s.rowSubtitle}>
          {busy ? chatText('downloading') : formatSize(payload.size) || chatText('openFile')}
        </Text>
      </View>
    </Pressable>
  );
}
const c = StyleSheet.create({
  time: { alignSelf: 'center', color: '#A2AABD', fontSize: 11, marginVertical: 20 },
  messageRow: { flexDirection: 'row', gap: 10, marginBottom: 18, alignItems: 'flex-start' },
  bubble: {
    paddingVertical: 12,
    paddingHorizontal: 15,
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderTopLeftRadius: 5,
  },
  mine: { backgroundColor: '#3D61F5', borderTopLeftRadius: 17, borderTopRightRadius: 5 },
  messageText: { color: '#28334B', fontSize: 15, lineHeight: 23 },
  sender: { fontSize: 11, color: '#8A95AB', marginBottom: 2 },
  delivery: { fontSize: 10, color: '#9FA9BE', marginTop: 2 },
  failed: { fontSize: 10, color: '#D36B77', marginTop: 2 },
  imageBox: {
    width: 190,
    height: 160,
    backgroundColor: '#E8ECF5',
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: { width: '100%', height: '100%' },
  file: {
    width: 235,
    minHeight: 88,
    borderRadius: 16,
    padding: 14,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  fileIcon: {
    width: 43,
    height: 49,
    borderRadius: 10,
    backgroundColor: '#EDF1FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  composer: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#EBEEF5',
  },
  tool: { width: 34, height: 42, alignItems: 'center', justifyContent: 'center' },
  toolGlyph: { fontSize: 29, color: '#63718E' },
  input: {
    flex: 1,
    borderRadius: 15,
    backgroundColor: '#F2F4F9',
    color: '#25314A',
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 43,
    maxHeight: 125,
    fontSize: 15,
    lineHeight: 23,
  },
  send: {
    height: 42,
    paddingHorizontal: 15,
    backgroundColor: '#3758F5',
    borderRadius: 13,
    justifyContent: 'center',
  },
  sendText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
  emojis: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, paddingVertical: 8 },
  emoji: { width: '12.5%', height: 48, alignItems: 'center', justifyContent: 'center' },
  attachments: { flexDirection: 'row', padding: 24, gap: 30 },
  attachmentButton: { alignItems: 'center', gap: 10 },
  attachmentIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  upload: {
    padding: 12,
    backgroundColor: '#EDF1FF',
    flexDirection: 'row',
    gap: 16,
    alignItems: 'center',
  },
  newMessages: {
    position: 'absolute',
    bottom: 85,
    right: 16,
    padding: 12,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    elevation: 2,
  },
});
