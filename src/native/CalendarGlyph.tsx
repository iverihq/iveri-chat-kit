import { StyleSheet, View } from 'react-native';

/** A calendar page drawn from boxes: no font every phone has carries one that takes a colour. */
export function CalendarGlyph({ color }: Readonly<{ color: string }>): React.JSX.Element {
    return (
        <View style={[styles.page, { borderColor: color }]}>
            <View style={[styles.head, { backgroundColor: color }]} />
            <View style={[styles.day, { backgroundColor: color }]} />
        </View>
    );
}

const styles = StyleSheet.create({
    page: { width: 17, height: 16, borderWidth: 1.6, borderRadius: 4, overflow: 'hidden' },
    head: { height: 3 },
    day: { position: 'absolute', right: 2.5, bottom: 2.5, width: 3, height: 3, borderRadius: 1 },
});
