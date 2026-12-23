import { StyleSheet, View } from 'react-native';

/** A head and shoulders in a frame: a person passed on. Drawn from boxes, as the calendar is. */
export function ContactGlyph({ color, size = 18 }: Readonly<{ color: string; size?: number }>): React.JSX.Element {
    return (
        <View style={[styles.frame, { width: size, height: size * 0.84, borderColor: color, borderRadius: size / 7 }]}>
            <View style={{ width: size * 0.26, height: size * 0.26, borderRadius: size, backgroundColor: color }} />
            <View
                style={{
                    width: size * 0.5,
                    height: size * 0.2,
                    borderTopLeftRadius: size,
                    borderTopRightRadius: size,
                    backgroundColor: color,
                }}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    frame: { borderWidth: 1.4, alignItems: 'center', justifyContent: 'center', gap: 1 },
});
