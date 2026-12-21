import { StyleSheet, View } from 'react-native';

/** A clock, drawn with views since the kit has no icon font on a phone: a message that goes out later. */
export function ClockGlyph({ color, size = 20 }: Readonly<{ color: string; size?: number }>): React.JSX.Element {
    const half = size / 2;

    return (
        <View
            style={[styles.face, { width: size, height: size, borderRadius: half, borderColor: color }]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
        >
            <View
                style={[
                    styles.hand,
                    { height: half * 0.6, left: half - 2.4, top: half * 0.24, backgroundColor: color },
                ]}
            />
            <View
                style={[
                    styles.across,
                    { width: half * 0.55, left: half - 2.4, top: half * 0.84 - 0.8, backgroundColor: color },
                ]}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    face: { borderWidth: 1.6 },
    hand: { position: 'absolute', width: 1.6, borderRadius: 1 },
    across: { position: 'absolute', height: 1.6, borderRadius: 1 },
});
