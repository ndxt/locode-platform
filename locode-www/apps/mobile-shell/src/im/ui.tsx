import { Pressable, StyleSheet, Text, TextInput, View, ActivityIndicator } from 'react-native';
import { chatText } from './strings';

const tones = ['#3D63F4', '#17A6A3', '#8257D9', '#E88B46', '#D45A87', '#567CB3'];
export function Avatar({
  name,
  id = name,
  size = 48,
  group = false,
}: {
  name: string;
  id?: string;
  size?: number;
  group?: boolean;
}) {
  let hash = 0;
  for (const letter of id) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: group ? size * 0.3 : size * 0.38,
        backgroundColor: tones[hash % tones.length],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {group ? (
        <View style={{ flexDirection: 'row', gap: 3, flexWrap: 'wrap', width: size * 0.48 }}>
          {[0, 1, 2, 3].map((key) => (
            <View
              key={key}
              style={{
                width: size * 0.2,
                height: size * 0.2,
                borderRadius: size * 0.06,
                backgroundColor: '#FFFFFFE8',
              }}
            />
          ))}
        </View>
      ) : (
        <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: size * 0.38 }}>
          {Array.from(name || 'L')
            .slice(0, 1)
            .join('')}
        </Text>
      )}
    </View>
  );
}
export function ChatIcon({ color }: { color: string }) {
  return (
    <View style={{ width: 22, height: 18, borderWidth: 1.8, borderColor: color, borderRadius: 6 }}>
      <View
        style={{
          position: 'absolute',
          width: 6,
          height: 6,
          borderBottomWidth: 1.8,
          borderLeftWidth: 1.8,
          borderColor: color,
          bottom: -4,
          left: 3,
          backgroundColor: '#FFFFFF',
          transform: [{ skewY: '-28deg' }],
        }}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 3, marginTop: 6 }}>
        {[0, 1, 2].map((key) => (
          <View
            key={key}
            style={{ width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: color }}
          />
        ))}
      </View>
    </View>
  );
}
export function Header({
  title,
  subtitle,
  back,
  action,
  actionLabel = chatText('more'),
  onAction,
  avatar,
}: {
  title: string;
  subtitle?: string;
  back?: () => void;
  action?: string;
  actionLabel?: string;
  onAction?: () => void;
  avatar?: { name: string; id: string };
}) {
  return (
    <View style={[s.header, back && { minHeight: 64, paddingVertical: 10 }]}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={chatText('back')}
          onPress={back}
          style={s.headerBack}
        >
          <Text style={s.back}>‹</Text>
        </Pressable>
      ) : null}
      {avatar ? (
        <View style={{ marginRight: 12 }}>
          <Avatar name={avatar.name} id={avatar.id} size={42} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[s.title, back && { fontSize: 20, letterSpacing: 0 }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
      </View>
      {onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          style={s.headerAction}
        >
          <Text style={s.actionGlyph}>{action || '•••'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
export function Search({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <View style={s.search}>
      <Text style={s.searchGlyph}>⌕</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={chatText('search')}
        placeholderTextColor="#949BAA"
        style={s.searchInput}
        clearButtonMode="while-editing"
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={chatText('search')}
      />
    </View>
  );
}
export function Notice({ message, retry }: { message?: string; retry?: () => void }) {
  if (!message) return null;
  return (
    <View style={s.notice} accessibilityRole="alert">
      <Text style={s.noticeText}>{message}</Text>
      {retry ? (
        <Pressable onPress={retry} accessibilityRole="button" hitSlop={8}>
          <Text style={s.link}>{chatText('retry')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
export function Empty({
  title,
  help,
  loading = false,
}: {
  title: string;
  help?: string;
  loading?: boolean;
}) {
  return (
    <View style={s.empty}>
      {loading ? (
        <ActivityIndicator color="#3758F5" />
      ) : (
        <View style={s.emptyIcon}>
          <ChatIcon color="#748CF0" />
        </View>
      )}
      <Text style={s.emptyTitle}>{title}</Text>
      {help ? <Text style={s.emptyHelp}>{help}</Text> : null}
    </View>
  );
}
export function PrimaryButton({
  title,
  onPress,
  busy = false,
  disabled = false,
  danger = false,
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.primary,
        danger && s.danger,
        (disabled || busy) && { opacity: 0.45 },
        pressed && { opacity: 0.8 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={danger ? '#B34A4A' : '#FFFFFF'} />
      ) : (
        <Text style={[s.primaryText, danger && { color: '#B34A4A' }]}>{title}</Text>
      )}
    </Pressable>
  );
}
export function DirectoryRow({
  title,
  subtitle,
  id,
  group,
  onPress,
  trailing,
  checked,
}: {
  title: string;
  subtitle?: string;
  id: string;
  group?: boolean;
  onPress: () => void;
  trailing?: React.ReactNode;
  checked?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityState={checked === undefined ? undefined : { checked }}
      onPress={onPress}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: '#F5F7FE' }]}
    >
      <Avatar name={title} id={id} group={group} />
      <View style={s.rowText}>
        <Text style={s.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={s.rowSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing || <Text style={s.chevron}>›</Text>}
    </Pressable>
  );
}
export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 82,
    paddingHorizontal: 24,
    paddingVertical: 15,
    gap: 12,
    backgroundColor: '#FFFFFF',
  },
  title: { fontSize: 26, fontWeight: '700', color: '#182139', letterSpacing: -0.5 },
  subtitle: { color: '#8992A4', fontSize: 12, marginTop: 5 },
  headerAction: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: '#EDF1FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionGlyph: { color: '#3659F5', fontSize: 25, lineHeight: 32 },
  headerBack: { width: 30, minHeight: 44, justifyContent: 'center', marginLeft: -8 },
  back: { fontSize: 40, lineHeight: 42, color: '#26324C' },
  search: {
    marginHorizontal: 24,
    backgroundColor: '#F2F4F9',
    borderRadius: 15,
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchGlyph: { color: '#8894AB', fontSize: 27 },
  searchInput: { flex: 1, fontSize: 14, color: '#26324C', paddingVertical: 9 },
  segments: {
    flexDirection: 'row',
    marginHorizontal: 24,
    marginTop: 24,
    marginBottom: 12,
    alignItems: 'center',
    gap: 26,
  },
  segment: { paddingBottom: 12, borderBottomWidth: 3, borderColor: 'transparent' },
  segmentSelected: { borderColor: '#3758F5' },
  segmentText: { fontSize: 17, fontWeight: '500', color: '#9098A7' },
  segmentActive: { color: '#19243C', fontWeight: '700' },
  row: {
    minHeight: 88,
    paddingHorizontal: 24,
    paddingVertical: 16,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
  },
  rowText: { flex: 1, gap: 7 },
  rowTitle: { fontSize: 16, fontWeight: '600', color: '#202B42' },
  rowSubtitle: { fontSize: 13, color: '#8C95A6', lineHeight: 19 },
  rowMeta: { alignItems: 'flex-end', gap: 10, minWidth: 42 },
  timestamp: { fontSize: 11, color: '#9AA2B2' },
  badge: {
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: '#F25F72',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  notice: {
    margin: 12,
    borderRadius: 12,
    backgroundColor: '#FFF0EB',
    padding: 12,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  noticeText: { flex: 1, color: '#A95436', fontSize: 13, lineHeight: 20 },
  link: { fontSize: 13, fontWeight: '600', color: '#3758F5' },
  empty: { paddingHorizontal: 32, paddingVertical: 72, alignItems: 'center', gap: 12 },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 27,
    backgroundColor: '#EFF3FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: { fontSize: 17, color: '#4E5B73', fontWeight: '600' },
  emptyHelp: { fontSize: 13, color: '#9AA2B2', textAlign: 'center', lineHeight: 21 },
  primary: {
    backgroundColor: '#3758F5',
    minHeight: 50,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  danger: { backgroundColor: '#FFF1F1' },
  chevron: { color: '#A7ADBA', fontSize: 24 },
  section: { backgroundColor: '#F6F7FB', paddingHorizontal: 24, paddingVertical: 13 },
  sectionText: { color: '#8D96A7', fontSize: 12, fontWeight: '600' },
  fieldLabel: { color: '#8D96A7', fontSize: 12, marginBottom: 10 },
  field: {
    borderRadius: 13,
    padding: 13,
    backgroundColor: '#F3F5FA',
    color: '#24304A',
    fontSize: 15,
    minHeight: 48,
  },
  form: { padding: 24, gap: 20 },
  profileCard: {
    alignItems: 'center',
    padding: 32,
    backgroundColor: '#F4F6FF',
    margin: 24,
    borderRadius: 26,
    gap: 14,
  },
  sheetBackdrop: { flex: 1, backgroundColor: '#111A2D44', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 24,
    gap: 16,
  },
});
