import { StyleSheet, View } from 'react-native';

/** A folder drawn from boxes: no font every phone has carries one that takes a colour. */
export function FolderGlyph({ color }: Readonly<{ color: string }>): React.JSX.Element {
    return (
        <View>
            <View style={[styles.tab, { backgroundColor: color }]} />
            <View style={[styles.body, { borderColor: color }]} />
        </View>
    );
}

const styles = StyleSheet.create({
    tab: { width: 8, height: 3, marginLeft: 1, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
    body: { width: 18, height: 13, borderWidth: 1.6, borderRadius: 3 },
});
