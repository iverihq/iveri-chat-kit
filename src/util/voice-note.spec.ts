import { describe, expect, it } from 'vitest';

import {
    conversation,
    GIORGI,
    keyTranslate,
    message,
    NINO,
    ownMessage,
    participant,
    uuid,
    voiceMessage,
} from '../testing/fixtures.js';

import {
    formatVoiceSpeed,
    heardText,
    isUnheardVoiceNote,
    nextVoiceNote,
    nextVoiceSpeed,
    parseVoiceSpeed,
} from './voice-note.js';

describe('the speed of voice notes', () => {
    it('goes round the three offered', () => {
        expect(nextVoiceSpeed(1)).toBe(1.5);
        expect(nextVoiceSpeed(1.5)).toBe(2);
        expect(nextVoiceSpeed(2)).toBe(1);
    });

    it('reads back only what is offered', () => {
        expect(parseVoiceSpeed('1.5')).toBe(1.5);
        expect(parseVoiceSpeed('9')).toBe(1);
        expect(parseVoiceSpeed(null)).toBe(1);
    });

    it('is written with the reader’s decimal sign', () => {
        expect(formatVoiceSpeed(1.5, 'en')).toBe('1.5×');
        expect(formatVoiceSpeed(1.5, 'ru')).toBe('1,5×');
    });
});

describe('isUnheardVoiceNote', () => {
    it('is only somebody else’s, kept, and not listened to', () => {
        expect(isUnheardVoiceNote(voiceMessage())).toBe(true);
        expect(isUnheardVoiceNote(voiceMessage({ voice: { isHeard: true } }))).toBe(false);
        expect(isUnheardVoiceNote(voiceMessage({ isOwn: true }))).toBe(false);
        expect(isUnheardVoiceNote(voiceMessage({ isDeleted: true }))).toBe(false);
    });

    it('is never one the server keeps nothing about', () => {
        expect(isUnheardVoiceNote(voiceMessage({ voice: null }))).toBe(false);
        expect(isUnheardVoiceNote(voiceMessage({ voice: undefined }))).toBe(false);
    });
});

describe('nextVoiceNote', () => {
    const first = voiceMessage({ seq: 1 });

    it('is the next one not listened to, past those that were', () => {
        const heard = voiceMessage({ seq: 2, voice: { isHeard: true } });
        const mine = voiceMessage({ seq: 3, isOwn: true });
        const next = voiceMessage({ seq: 4 });
        expect(nextVoiceNote([first, heard, mine, next], first.id)).toBe(next.id);
    });

    it('stops at anything that is not a voice note', () => {
        expect(nextVoiceNote([first, message({ seq: 2 }), voiceMessage({ seq: 3 })], first.id)).toBeNull();
    });

    it('stops at a deleted one, at the end, and when it is not held', () => {
        expect(nextVoiceNote([first, voiceMessage({ seq: 2, isDeleted: true })], first.id)).toBeNull();
        expect(nextVoiceNote([first], first.id)).toBeNull();
        expect(nextVoiceNote([first], uuid())).toBeNull();
    });
});

describe('heardText', () => {
    const mine = (heardBy: string[]): ReturnType<typeof ownMessage> =>
        ownMessage({ voice: { isHeard: true, heardBy: heardBy as never } });
    const group = conversation({
        isGroup: true,
        participants: [
            participant({ userId: NINO, displayName: 'Nino' }),
            participant({ userId: GIORGI, displayName: 'Giorgi' }),
        ],
    });

    it('is one word between two people', () => {
        expect(heardText(mine([NINO]), conversation({ isGroup: false }), keyTranslate)).toBe('chat.voice.heard');
    });

    it('names people in a group and counts those it cannot name', () => {
        expect(heardText(mine([NINO, GIORGI]), group, keyTranslate)).toBe(
            'chat.voice.heard-by {"names":"Nino, Giorgi"}',
        );
        expect(heardText(mine([NINO, uuid()]), group, keyTranslate)).toBe(
            'chat.voice.heard-by-more {"names":"Nino","count":1}',
        );
        expect(heardText(mine([uuid()]), group, keyTranslate)).toBe('chat.voice.heard-count {"count":1}');
    });

    it('says nothing until somebody has, nor about somebody else’s', () => {
        expect(heardText(mine([]), group, keyTranslate)).toBeNull();
        expect(
            heardText(voiceMessage({ voice: { isHeard: true, heardBy: [GIORGI] } }), group, keyTranslate),
        ).toBeNull();
    });
});
