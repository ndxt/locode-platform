import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useCurrentLocale } from '@shenbi/i18n/core';
import type { ChatTarget, Group, GroupMember } from '@shenbi/im/types';
import { getMessageTimestamp } from '@shenbi/im/message-utils';
import {
  conversationTarget,
  groupPermissions,
  messageSummary,
  targetKey,
  type Contact,
} from './model';
import { useNativeIm } from './provider';
import { errorMessage } from './session';
import { chatText } from './strings';
import { Avatar, DirectoryRow, Empty, Header, Notice, PrimaryButton, Search, s } from './ui';
import { ConversationScreen } from './conversation';
import { inviteToGroup } from './groups';

export type ChatRoutes = {
  Chats: undefined;
  Conversation: { target: ChatTarget };
  Contact: { contact: Contact };
  Group: { groupId: string };
  Select: { groupId?: string; name?: string; excluded?: string[] } | undefined;
  Contacts: undefined;
};
const Stack = createNativeStackNavigator<ChatRoutes>();
export function ChatNavigator() {
  return (
    <Stack.Navigator
      initialRouteName="Chats"
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFFFFF' } }}
    >
      <Stack.Screen name="Chats" component={ChatHomeScreen} />
      <Stack.Screen name="Conversation" component={ConversationScreen} />
      <Stack.Screen name="Contact" component={ContactScreen} />
      <Stack.Screen name="Group" component={GroupScreen} />
      <Stack.Screen name="Select" component={SelectMembersScreen} />
      <Stack.Screen name="Contacts" component={ContactsScreen} />
    </Stack.Navigator>
  );
}
function displayTime(value: unknown): string {
  const time = getMessageTimestamp({ sendTime: value as string });
  if (!time) return '';
  const date = new Date(time),
    now = new Date();
  if (date.toDateString() === now.toDateString())
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return date.toDateString() === yesterday.toDateString()
    ? chatText('yesterday')
    : date.getMonth() + 1 + '/' + date.getDate();
}
export function ChatHomeScreen({ navigation }: NativeStackScreenProps<ChatRoutes, 'Chats'>) {
  useCurrentLocale();
  const { state, session } = useNativeIm();
  const [tab, setTab] = useState<'messages' | 'contacts'>('messages');
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const focused = useIsFocused();
  const searchRef = useRef(search);
  searchRef.current = search;
  useFocusEffect(
    useCallback(() => {
      void session.refreshInbox();
      if (tab === 'contacts') void session.loadContacts(searchRef.current);
    }, [session, tab]),
  );
  useEffect(() => {
    if (tab !== 'contacts' || !focused) return;
    const timer = setTimeout(() => {
      const current = session.getSnapshot();
      if (current.contactSearch !== search || (!current.contactsLoading && !current.contactPage))
        void session.loadContacts(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, session, tab, focused]);
  const query = search.trim().toLocaleLowerCase();
  const conversations = state.conversations.filter((row) =>
    (row.targetName || row.targetId || '').toLocaleLowerCase().includes(query),
  );
  const directory = useMemo(() => {
    const entries: Array<{
      kind: 'section' | 'person' | 'group' | 'more';
      id: string;
      title: string;
      contact?: Contact;
      group?: Group;
    }> = [];
    const contacts = state.contacts.filter(
      (contact) =>
        !query ||
        (contact.userName + ' ' + (contact.loginName || '')).toLocaleLowerCase().includes(query),
    );
    if (contacts.length) entries.push({ kind: 'section', id: 'people', title: chatText('people') });
    contacts.forEach((contact) =>
      entries.push({ kind: 'person', id: contact.userCode, title: contact.userName, contact }),
    );
    if (state.contactsMore && state.contactSearch === search)
      entries.push({ kind: 'more', id: 'more-contacts', title: chatText('loadMore') });
    for (const [type, title] of [
      ['G', chatText('groups')],
      ['W', chatText('workGroups')],
      ['U', chatText('organizations')],
    ]) {
      const groups = state.groups.filter(
        (group) =>
          group.groupType === type && (group.groupName || '').toLocaleLowerCase().includes(query),
      );
      if (groups.length) entries.push({ kind: 'section', id: type, title: title! });
      groups.forEach((group) =>
        entries.push({
          kind: 'group',
          id: group.groupId!,
          title: group.groupName || group.groupId!,
          group,
        }),
      );
    }
    return entries;
  }, [query, search, state.contactSearch, state.contacts, state.contactsMore, state.groups]);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.screen}>
      <Header
        title={chatText('chat')}
        subtitle={state.userName || 'Locode'}
        avatar={{ name: state.userName || 'Locode', id: state.userCode }}
        action="＋"
        actionLabel={chatText('newChat')}
        onAction={() => setMenuOpen(true)}
      />
      <Search value={search} onChange={setSearch} />
      <View style={s.segments}>
        {(['messages', 'contacts'] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
            onPress={() => setTab(value)}
            style={[s.segment, tab === value && s.segmentSelected]}
          >
            <Text style={[s.segmentText, tab === value && s.segmentActive]}>{chatText(value)}</Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            chatText(state.status) + (state.status !== 'connected' ? ' · ' + chatText('retry') : '')
          }
          disabled={state.status === 'connected'}
          hitSlop={12}
          onPress={() => {
            session.setError();
            session.reconnect();
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
        >
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: state.status === 'connected' ? '#2CBC91' : '#F0AD54',
            }}
          />
          <Text style={{ fontSize: 10, color: '#9AA2B2' }}>{chatText(state.status)}</Text>
        </Pressable>
      </View>
      <Notice
        message={state.error}
        retry={() => {
          session.setError();
          session.reconnect();
          void session.refreshInbox();
        }}
      />
      {tab === 'messages' ? (
        <FlatList
          data={conversations}
          keyExtractor={(row) => targetKey(conversationTarget(row))}
          refreshing={state.inboxLoading}
          onRefresh={() => {
            void session.refreshInbox();
          }}
          onEndReached={() => {
            if (!query) void session.refreshInbox(true);
          }}
          onEndReachedThreshold={0.3}
          ListEmptyComponent={
            <Empty
              title={query ? chatText('noResults') : chatText('emptyInbox')}
              help={query ? undefined : chatText('emptyInboxHelp')}
              loading={state.inboxLoading}
            />
          }
          renderItem={({ item }) => {
            const target = conversationTarget(item),
              draft = state.drafts[targetKey(target)];
            return (
              <DirectoryRow
                title={item.targetName || target.id}
                id={target.id}
                group={target.type === 'group'}
                subtitle={
                  draft
                    ? chatText('draft') + draft
                    : messageSummary({
                        contentType: item.lastMsgType,
                        content: item.lastMsgContent,
                      })
                }
                onPress={() => navigation.navigate('Conversation', { target })}
                trailing={
                  <View style={s.rowMeta}>
                    <Text style={s.timestamp}>{displayTime(item.lastMsgTime)}</Text>
                    {item.unreadCount ? (
                      <View style={s.badge}>
                        <Text style={s.badgeText}>
                          {item.unreadCount > 99 ? '99+' : item.unreadCount}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                }
              />
            );
          }}
        />
      ) : (
        <>
          <Notice
            message={state.directoryError}
            retry={() => {
              void session.retryDirectory();
            }}
          />
          <FlatList
            data={directory}
            keyExtractor={(row) => row.kind + ':' + row.id}
            refreshing={state.contactsLoading}
            onRefresh={() => {
              void session.loadContacts(search);
              void session.loadGroups();
            }}
            ListEmptyComponent={
              <Empty
                title={query ? chatText('noResults') : chatText('emptyContacts')}
                loading={state.contactsLoading}
              />
            }
            renderItem={({ item }) =>
              item.kind === 'section' ? (
                <View style={s.section}>
                  <Text style={s.sectionText}>{item.title}</Text>
                </View>
              ) : item.kind === 'more' ? (
                <Pressable
                  style={{ padding: 20, alignItems: 'center' }}
                  onPress={() => {
                    void session.loadContacts(search, true);
                  }}
                >
                  <Text style={s.link}>
                    {state.contactsLoading ? chatText('loading') : item.title}
                  </Text>
                </Pressable>
              ) : (
                <DirectoryRow
                  title={item.title}
                  id={item.id}
                  group={item.kind === 'group'}
                  subtitle={item.contact?.loginName || item.group?.groupNotice || undefined}
                  onPress={() =>
                    item.contact
                      ? navigation.navigate('Contact', { contact: item.contact })
                      : navigation.navigate('Conversation', {
                          target: { type: 'group', id: item.id, title: item.title },
                        })
                  }
                />
              )
            }
          />
        </>
      )}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable style={s.sheetBackdrop} onPress={() => setMenuOpen(false)}>
          <View style={s.sheet}>
            <PrimaryButton
              title={chatText('newChat')}
              onPress={() => {
                setMenuOpen(false);
                navigation.navigate('Contacts');
              }}
            />
            <PrimaryButton
              title={chatText('newGroup')}
              onPress={() => {
                setMenuOpen(false);
                navigation.navigate('Select');
              }}
            />
            <Pressable
              onPress={() => setMenuOpen(false)}
              style={{ padding: 12, alignItems: 'center' }}
            >
              <Text style={s.rowSubtitle}>{chatText('cancel')}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
function ContactsScreen({ navigation }: NativeStackScreenProps<ChatRoutes, 'Contacts'>) {
  useCurrentLocale();
  const { state, session } = useNativeIm();
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      void session.loadContacts(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, session]);
  return (
    <SafeAreaView style={s.screen}>
      <Header title={chatText('newChat')} back={navigation.goBack} />
      <Search value={search} onChange={setSearch} />
      <Notice
        message={state.directoryError}
        retry={() => {
          void session.retryDirectory();
        }}
      />
      <FlatList
        data={state.contacts}
        keyExtractor={(row) => row.userCode}
        onEndReached={() => {
          void session.loadContacts(search, true);
        }}
        ListEmptyComponent={
          <Empty title={chatText('emptyContacts')} loading={state.contactsLoading} />
        }
        renderItem={({ item }) => (
          <DirectoryRow
            title={item.userName}
            subtitle={item.loginName}
            id={item.userCode}
            onPress={() =>
              navigation.replace('Conversation', {
                target: { type: 'private', id: item.userCode, title: item.userName },
              })
            }
          />
        )}
      />
    </SafeAreaView>
  );
}
function ContactScreen({ route, navigation }: NativeStackScreenProps<ChatRoutes, 'Contact'>) {
  useCurrentLocale();
  const { contact } = route.params;
  return (
    <SafeAreaView style={s.screen}>
      <Header title={chatText('contactInfo')} back={navigation.goBack} />
      <View style={s.profileCard}>
        <Avatar name={contact.userName} id={contact.userCode} size={80} />
        <Text style={s.title}>{contact.userName}</Text>
        <Text style={s.rowSubtitle}>
          {chatText('account')} · {contact.loginName || contact.userCode}
        </Text>
      </View>
      <View style={{ padding: 24 }}>
        <PrimaryButton
          title={chatText('chatWith')}
          onPress={() =>
            navigation.popTo('Conversation', {
              target: { type: 'private', id: contact.userCode, title: contact.userName },
            })
          }
        />
      </View>
    </SafeAreaView>
  );
}
function GroupScreen({ route, navigation }: NativeStackScreenProps<ChatRoutes, 'Group'>) {
  useCurrentLocale();
  const { session, state } = useNativeIm();
  const [group, setGroup] = useState<Group>();
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [name, setName] = useState(''),
    [notice, setNotice] = useState('');
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const groupId = route.params.groupId;
  const loadedGroupId = useRef(groupId);
  const load = useCallback(async () => {
    const [value, people] = await Promise.all([
      session.api.getGroup(groupId),
      session.api.listGroupMembers(groupId),
    ]);
    return { value, people };
  }, [groupId, session]);
  const [revision, setRevision] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      setError('');
      if (loadedGroupId.current !== groupId) {
        loadedGroupId.current = groupId;
        setGroup(undefined);
        setMembers([]);
      }
      void load()
        .then(({ value, people }) => {
          if (!live) return;
          setGroup(value);
          setMembers(people);
          setName(value.groupName || '');
          setNotice(value.groupNotice || '');
        })
        .catch((reason) => {
          if (live) setError(errorMessage(reason));
        });
      return () => {
        live = false;
      };
    }, [load, revision]),
  );
  const permissions = groupPermissions(
    group || {},
    members.find((member) => member.userCode === state.userCode),
    state.userCode,
  );
  async function act(operation: () => Promise<void>, after?: () => void) {
    setBusy(true);
    setError('');
    try {
      await operation();
      after?.();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  function leave(dissolve: boolean) {
    Alert.alert(
      chatText(dissolve ? 'dissolveGroup' : 'leaveGroup'),
      chatText(dissolve ? 'dissolveConfirm' : 'leaveConfirm'),
      [
        { text: chatText('cancel'), style: 'cancel' },
        {
          text: chatText('confirm'),
          style: 'destructive',
          onPress: () => {
            void act(
              () => session.removeGroup(groupId, dissolve),
              () => navigation.popTo('Chats'),
            );
          },
        },
      ],
    );
  }
  return (
    <SafeAreaView style={s.screen}>
      <Header title={chatText('groupInfo')} back={navigation.goBack} />
      <Notice message={error} retry={() => setRevision((value) => value + 1)} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={s.profileCard}>
          <Avatar name={group?.groupName || groupId} id={groupId} group size={72} />
          <Text style={[s.title, { fontSize: 22 }]}>{group?.groupName || groupId}</Text>
          <Text style={s.rowSubtitle}>
            {chatText('members')} · {members.length}
          </Text>
        </View>
        <View style={s.form}>
          <View>
            <Text style={s.fieldLabel}>{chatText('groupName')}</Text>
            <TextInput
              style={s.field}
              value={name}
              onChangeText={setName}
              editable={permissions.edit && !busy}
              maxLength={100}
            />
          </View>
          <View>
            <Text style={s.fieldLabel}>{chatText('groupNotice')}</Text>
            <TextInput
              style={[s.field, { minHeight: 84, textAlignVertical: 'top' }]}
              value={notice}
              onChangeText={setNotice}
              editable={permissions.edit && !busy}
              multiline
              maxLength={2000}
              placeholder={chatText('groupEmptyNotice')}
            />
          </View>
          {permissions.edit ? (
            <PrimaryButton
              title={chatText('save')}
              busy={busy}
              onPress={() => {
                if (!name.trim()) {
                  setError(chatText('groupNameRequired'));
                  return;
                }
                void act(async () => {
                  await session.api.updateGroup(groupId, {
                    ...group,
                    groupName: name.trim(),
                    groupNotice: notice,
                    topUnit: group?.topUnit || state.topUnit,
                  });
                  setGroup((value) => ({ ...value, groupName: name.trim(), groupNotice: notice }));
                  await session.loadGroups();
                });
              }}
            />
          ) : null}
          {permissions.invite ? (
            <PrimaryButton
              title={chatText('invite')}
              disabled={busy}
              onPress={() =>
                navigation.navigate('Select', {
                  groupId,
                  name: group?.groupName,
                  excluded: members.map((member) => member.userCode || ''),
                })
              }
            />
          ) : null}
          {group && group.groupType !== 'G' ? (
            <Text style={s.rowSubtitle}>{chatText('managedGroup')}</Text>
          ) : null}
        </View>
        <View style={s.section}>
          <Text style={s.sectionText}>{chatText('members')}</Text>
        </View>
        {members.map((member) => {
          const person = state.contacts.find((contact) => contact.userCode === member.userCode);
          const title = person?.userName || member.groupAlias || member.userCode || '';
          return (
            <DirectoryRow
              key={member.userCode}
              title={title}
              id={member.userCode || title}
              subtitle={
                group?.creator === member.userCode
                  ? chatText('owner')
                  : member.roleCode === 'M' || member.roleCode === 'O'
                    ? chatText('admin')
                    : undefined
              }
              onPress={() => {
                if (member.userCode && member.userCode !== state.userCode)
                  navigation.navigate('Contact', {
                    contact: person || { userCode: member.userCode, userName: title },
                  });
              }}
              trailing={
                permissions.remove &&
                member.userCode !== state.userCode &&
                member.userCode !== group?.creator ? (
                  <Pressable
                    disabled={busy}
                    accessibilityRole="button"
                    onPress={() =>
                      Alert.alert(chatText('removeMember'), chatText('removeConfirm'), [
                        { text: chatText('cancel'), style: 'cancel' },
                        {
                          text: chatText('confirm'),
                          style: 'destructive',
                          onPress: () => {
                            void act(async () => {
                              await session.api.removeGroupMember(groupId, member.userCode!);
                              setRevision((value) => value + 1);
                            });
                          },
                        },
                      ])
                    }
                  >
                    <Text style={{ color: '#C75D6C', fontSize: 12 }}>
                      {chatText('removeMember')}
                    </Text>
                  </Pressable>
                ) : (
                  <View />
                )
              }
            />
          );
        })}
        <View style={s.form}>
          {permissions.leave ? (
            <PrimaryButton
              title={chatText('leaveGroup')}
              danger
              busy={busy}
              onPress={() => leave(false)}
            />
          ) : null}
          {permissions.dissolve ? (
            <PrimaryButton
              title={chatText('dissolveGroup')}
              danger
              busy={busy}
              onPress={() => leave(true)}
            />
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
function SelectMembersScreen({ route, navigation }: NativeStackScreenProps<ChatRoutes, 'Select'>) {
  useCurrentLocale();
  const { state, session } = useNativeIm();
  const existingGroup = route.params?.groupId;
  const [name, setName] = useState(route.params?.name || '');
  const [search, setSearch] = useState(''),
    [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const created = useRef<string | undefined>(existingGroup);
  const selectedNames = useRef(new Map<string, string>());
  useEffect(() => {
    const timer = setTimeout(() => {
      void session.loadContacts(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, session]);
  async function submit() {
    if (!name.trim()) {
      setError(chatText('groupNameRequired'));
      return;
    }
    if (!state.topUnit) {
      setError(chatText('contextFailed'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { groupId, failed } = await inviteToGroup(session.api, {
        groupId: created.current,
        topUnit: state.topUnit,
        name,
        selected: [...selected],
        onCreated: (id) => {
          created.current = id;
        },
      });
      await session.loadGroups();
      if (failed.length) {
        setSelected(new Set(failed));
        setError(chatText(existingGroup ? 'invitePartial' : 'inviteFailed'));
        return;
      }
      if (existingGroup) navigation.goBack();
      else
        navigation.replace('Conversation', {
          target: { type: 'group', id: groupId, title: name.trim() },
        });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={s.screen}>
      <Header title={chatText(existingGroup ? 'invite' : 'newGroup')} back={navigation.goBack} />
      {!existingGroup ? (
        <View style={{ paddingHorizontal: 24, paddingBottom: 18 }}>
          <TextInput
            style={s.field}
            value={name}
            onChangeText={setName}
            placeholder={chatText('groupName')}
            editable={!created.current && !busy}
            maxLength={100}
          />
        </View>
      ) : null}
      <Search value={search} onChange={setSearch} />
      <Notice
        message={error || state.directoryError}
        retry={
          state.directoryError
            ? () => {
                void session.retryDirectory();
              }
            : undefined
        }
      />
      <Text style={{ ...s.fieldLabel, marginHorizontal: 24, marginTop: 18 }}>
        {chatText('selected', { count: selected.size })}
        {selected.size
          ? ' · ' + [...selected].map((code) => selectedNames.current.get(code) || code).join('、')
          : ''}
      </Text>
      <FlatList
        data={state.contacts.filter(
          (contact) => !route.params?.excluded?.includes(contact.userCode),
        )}
        keyExtractor={(row) => row.userCode}
        onEndReached={() => {
          void session.loadContacts(search, true);
        }}
        ListEmptyComponent={
          <Empty title={chatText('emptyContacts')} loading={state.contactsLoading} />
        }
        renderItem={({ item }) => (
          <DirectoryRow
            title={item.userName}
            id={item.userCode}
            subtitle={item.loginName}
            checked={selected.has(item.userCode)}
            onPress={() => {
              if (busy) return;
              selectedNames.current.set(item.userCode, item.userName);
              setSelected((current) => {
                const next = new Set(current);
                if (next.has(item.userCode)) next.delete(item.userCode);
                else next.add(item.userCode);
                return next;
              });
            }}
            trailing={
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 8,
                  borderWidth: selected.has(item.userCode) ? 0 : 1.5,
                  borderColor: '#CAD1E1',
                  backgroundColor: selected.has(item.userCode) ? '#3758F5' : '#FFFFFF',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {selected.has(item.userCode) ? (
                  <Text importantForAccessibility="no" style={{ color: '#FFFFFF' }}>
                    ✓
                  </Text>
                ) : null}
              </View>
            }
          />
        )}
      />
      <View style={{ padding: 24 }}>
        <PrimaryButton
          title={chatText(existingGroup || created.current ? 'done' : 'create')}
          busy={busy}
          onPress={() => {
            void submit();
          }}
        />
      </View>
    </SafeAreaView>
  );
}
