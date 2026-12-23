import type { Nullable } from '@iveri/contracts';
import type { ChatImage } from '@iveri/contracts/chat';
import { Image, StyleSheet, View } from 'react-native';

import { initialsOf } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

/** A person's photograph, or their initials in the accent's soft colour. Decoration: the name is always beside it. */
export function PersonFace({
    name,
    image,
    size,
}: Readonly<{ name: string; image: Nullable<ChatImage>; size: number }>): React.JSX.Element {
    const { theme } = useChatNative();
    const circle = { width: size, height: size, borderRadius: size / 2 };

    if (image !== null) return <Image source={{ uri: image.thumbnailUrl }} accessible={false} style={circle} />;

    return (
        <View aria-hidden style={[styles.initials, circle, { backgroundColor: theme.color.accentSoft }]}>
            <ChatText style={{ color: theme.color.accent, fontSize: size * 0.36, fontWeight: '600' }}>
                {initialsOf(name)}
            </ChatText>
        </View>
    );
}

const styles = StyleSheet.create({ initials: { alignItems: 'center', justifyContent: 'center' } });
