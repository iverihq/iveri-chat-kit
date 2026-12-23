import { StyleSheet, View } from 'react-native';

/** Two rows, one ticked off: a shared list. Drawn from boxes, as the calendar is. */
export function ChecklistGlyph({ color }: Readonly<{ color: string }>): React.JSX.Element {
    return (
        <View style={styles.glyph}>
            {[true, false].map((isDone) => (
                <View key={String(isDone)} style={styles.row}>
                    <View style={[styles.box, { borderColor: color }, isDone && { backgroundColor: color }]} />
                    <View style={[styles.line, { backgroundColor: color }]} />
                </View>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    glyph: { width: 18, gap: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    box: { width: 6, height: 6, borderWidth: 1.4, borderRadius: 1.5 },
    line: { flex: 1, height: 1.6, borderRadius: 1 },
});
