import type { Nullable } from '@iveri/contracts';
import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { LABEL_MIN_PX, labelFitsBeside } from '../util/index.js';

import { ChatText } from './ChatText.js';

export interface NameWithLabelProps {
    name: string;
    label: Nullable<string>;
    nameStyle: StyleProp<TextStyle>;
    labelStyle: StyleProp<TextStyle>;
    style?: StyleProp<ViewStyle>;
}

/**
 * A person's name with the product's label beside it ("Driver", a job title), in a row of its own. The label gives way
 * first: it shrinks before the name and is cut, never wider than about half the row nor narrower than `LABEL_MIN_PX`,
 * and is left out where the row is narrower than `LABEL_ROW_MIN_PX`, so it never shows as its own padding. A row
 * among others passes `style={{ flex: 1 }}`.
 */
export function NameWithLabel({
    name,
    label,
    nameStyle,
    labelStyle,
    style,
}: Readonly<NameWithLabelProps>): React.JSX.Element {
    const [width, setWidth] = useState<number | null>(null);
    const showsLabel = label !== null && labelFitsBeside(width);

    return (
        <View
            style={[styles.row, style]}
            onLayout={(event) => {
                setWidth(event.nativeEvent.layout.width);
            }}
        >
            <ChatText style={[styles.name, nameStyle]} numberOfLines={1}>
                {name}
            </ChatText>
            {showsLabel && (
                <ChatText style={[labelStyle, styles.label]} numberOfLines={1}>
                    {label}
                </ChatText>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0, overflow: 'hidden' },
    name: { flexShrink: 1 },
    label: { flexShrink: 100, minWidth: LABEL_MIN_PX, maxWidth: '45%' },
});
