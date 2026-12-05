type Script = 'georgian' | 'cyrillic' | 'latin' | 'other';

function scriptOf(character: string): Script | null {
    if (/\p{Script=Georgian}/u.test(character)) return 'georgian';
    if (/\p{Script=Cyrillic}/u.test(character)) return 'cyrillic';
    if (/\p{Script=Latin}/u.test(character)) return 'latin';
    if (/\p{L}/u.test(character)) return 'other';

    // Spaces, digits, punctuation and emoji belong to no script and stay with the run they sit in.
    return null;
}

/**
 * A string cut where its writing system changes, so each piece can be set in a face that has its letters.
 *
 * ⚠ **React Native has no per-glyph font fallback**: a run names one face, and letters that face lacks
 * fall to the system font, which on the web export is a serif. A Russian notice naming a Georgian person
 * ("ნინო ბერიძე закрепил(а) сообщение") is one run holding two scripts no single face here covers, so it
 * has to be split. A browser does this by itself, which is why only the native components need it.
 *
 * Characters of no script (spaces, digits, punctuation, emoji) join the run before them, or the first
 * run when they lead, so a split never happens inside a word and the pieces join back to the input.
 */
export function scriptRuns(text: string): string[] {
    const runs: string[] = [];
    let current = '';
    let currentScript: Script | null = null;

    for (const character of text) {
        const script = scriptOf(character);
        if (script === null || currentScript === null || script === currentScript) {
            current += character;
            if (script !== null) currentScript = script;
            continue;
        }

        runs.push(current);
        current = character;
        currentScript = script;
    }

    if (current !== '') runs.push(current);

    return runs;
}
