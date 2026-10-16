import { Text, View } from 'react-native';

const hidden = {
  accessible: false as const,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants' as const,
};

const box = {
  width: 24,
  height: 24,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};

export function PersonIcon({ color }: { color: string }) {
  return (
    <View style={box} {...hidden}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <View
        style={{
          width: 16,
          height: 8,
          marginTop: 2,
          borderTopLeftRadius: 8,
          borderTopRightRadius: 8,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

export function LockIcon({ color, cutout }: { color: string; cutout: string }) {
  return (
    <View style={[box, { justifyContent: 'flex-end', paddingBottom: 2 }]} {...hidden}>
      <View
        style={{
          width: 10,
          height: 7,
          borderWidth: 2,
          borderBottomWidth: 0,
          borderColor: color,
          borderTopLeftRadius: 6,
          borderTopRightRadius: 6,
        }}
      />
      <View
        style={{
          width: 16,
          height: 11,
          marginTop: -1,
          borderRadius: 3,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: color,
        }}
      >
        <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: cutout }} />
      </View>
    </View>
  );
}

export function EyeIcon({ color, off = false }: { color: string; off?: boolean }) {
  return (
    <View style={box} {...hidden}>
      <View
        style={{
          width: 22,
          height: 12,
          borderWidth: 2,
          borderRadius: 11,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {off ? null : (
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
        )}
      </View>
      {off ? (
        <View
          style={{
            position: 'absolute',
            width: 22,
            height: 2,
            borderRadius: 1,
            backgroundColor: color,
            transform: [{ rotate: '-35deg' }],
          }}
        />
      ) : null}
    </View>
  );
}

export function HelpIcon({ color }: { color: string }) {
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderWidth: 2,
        borderRadius: 12,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      {...hidden}
    >
      <Text
        style={{
          color,
          fontSize: 14,
          lineHeight: 18,
          fontWeight: '700',
          includeFontPadding: false,
        }}
      >
        ?
      </Text>
    </View>
  );
}

export function ErrorIcon({ color }: { color: string }) {
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderWidth: 2,
        borderRadius: 11,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      {...hidden}
    >
      <Text
        style={{
          color,
          fontSize: 14,
          lineHeight: 16,
          fontWeight: '700',
          includeFontPadding: false,
        }}
      >
        !
      </Text>
    </View>
  );
}

export function ServerIcon({ color }: { color: string }) {
  return (
    <View style={box} {...hidden}>
      <View
        style={{
          width: 18,
          height: 16,
          borderWidth: 2,
          borderRadius: 3,
          borderColor: color,
          justifyContent: 'space-evenly',
          paddingHorizontal: 2,
        }}
      >
        <View style={{ height: 2, backgroundColor: color }} />
        <View style={{ height: 2, backgroundColor: color }} />
      </View>
    </View>
  );
}

export function CheckIcon({ color }: { color: string }) {
  return (
    <View
      style={{
        width: 10,
        height: 6,
        marginTop: -2,
        borderLeftWidth: 2,
        borderBottomWidth: 2,
        borderColor: color,
        transform: [{ rotate: '-45deg' }],
      }}
      {...hidden}
    />
  );
}
