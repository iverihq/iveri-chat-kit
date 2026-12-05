import type { ReactNode } from 'react';
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { scriptRuns } from '../util/index.js';

import { useChatNative, type ChatTextWeight } from './native-context.js';

function textOf(children: ReactNode): string {
    if (typeof children === 'string') return children;
    if (typeof children === 'number') return String(children);
    if (Array.isArray(children)) return children.map(textOf).join('');

    return '';
}

/** Only plain text can be cut by script; a run holding elements is set whole, as each element sets itself. */
function isPlainText(children: ReactNode): boolean {
    if (typeof children === 'string' || typeof children === 'number') return true;
    if (Array.isArray(children)) return children.every(isPlainText);

    return false;
}

interface Piece {
    /** Where the piece starts in the run: unique, and stable for one string. */
    start: number;
    text: string;
    fontFamily: string | undefined;
}

/** The run cut where the face changes, with neighbours that share a face joined again. */
function piecesOf(
    text: string,
    weight: ChatTextWeight,
    resolve: (text: string, weight: ChatTextWeight) => string | undefined,
): Piece[] {
    const pieces: Piece[] = [];
    let start = 0;
    for (const run of scriptRuns(text)) {
        const fontFamily = resolve(run, weight);
        const last = pieces.at(-1);
        if (last !== undefined && last.fontFamily === fontFamily) last.text += run;
        else pieces.push({ start, text: run, fontFamily });
        start += run.length;
    }

    return pieces;
}

function weightOf(value: unknown): ChatTextWeight {
    const weight = typeof value === 'number' ? String(value) : value;
    if (weight === 'bold' || weight === '700' || weight === '800' || weight === '900') return '700';
    if (weight === '600' || weight === '500') return weight;

    return '400';
}

/**
 * Every piece of text the native components draw, set in the face the app's rule picks for that run
 * (`resolveFontFamily`), because React Native names one face per run and has no fallback for a script
 * the face lacks. When the rule picks a face, the weight is cleared: a static face already is its
 * weight, and leaving it lets Android synthesise a bold on top of one.
 */
export function ChatText({
    style,
    children,
    ...rest
}: Readonly<TextProps & { children?: ReactNode }>): React.JSX.Element {
    const { resolveFontFamily, theme } = useChatNative();
    const flattened = StyleSheet.flatten(style) as TextStyle | undefined;
    const weight = weightOf(flattened?.fontWeight);
    // A run mixing scripts no single face covers (a Georgian name in a Russian notice) is cut, each piece in
    // its own face; one face for the whole run would drop the other script's letters to the system font.
    const pieces =
        resolveFontFamily !== undefined && isPlainText(children)
            ? piecesOf(textOf(children), weight, resolveFontFamily)
            : [];
    // The app's per-script rule first, because a theme's single face may lack the script; the theme's face
    // where the rule picks none.
    const fontFamily =
        (pieces.length > 0 ? pieces[0]?.fontFamily : resolveFontFamily?.(textOf(children), weight)) ?? theme.fontFamily;

    return (
        <Text
            {...rest}
            style={[
                { color: theme.color.ink },
                style,
                fontFamily === undefined ? null : { fontFamily, fontWeight: undefined },
            ]}
        >
            {pieces.length > 1
                ? pieces.map((piece) => (
                      <Text
                          key={piece.start}
                          style={piece.fontFamily === undefined ? null : { fontFamily: piece.fontFamily }}
                      >
                          {piece.text}
                      </Text>
                  ))
                : children}
        </Text>
    );
}
