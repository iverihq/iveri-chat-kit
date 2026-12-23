import { CHAT_CHECKLIST_MAX_ITEMS, ChatChecklistRefusal } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { ChatApiError } from '../client/index.js';
import { checklistItem, checklistMessage, keyTranslate, uuid } from '../testing/fixtures.js';

import {
    applyMyTick,
    checklistDraftItems,
    checklistDraftProblem,
    checklistItemNote,
    describeChecklistError,
    doneCount,
    itemToAdd,
} from './checklist.js';

const NOW = new Date('2026-12-23T10:00:00.000Z');

describe('my tick on a list', () => {
    const { checklist } = checklistMessage();
    const [milk, bread] = checklist.items;

    it('names me, and unticking names nobody', () => {
        const ticked = applyMyTick(checklist, { itemId: milk.id, isDone: true, name: 'Me', now: NOW });
        expect(ticked.items[0]).toMatchObject({ doneAt: NOW.toISOString(), doneByName: 'Me' });
        expect(doneCount(ticked)).toBe(2);

        const unticked = applyMyTick(ticked, { itemId: milk.id, isDone: false, name: 'Me', now: NOW });
        expect(unticked).toEqual(checklist);
    });

    it('leaves a thing somebody else ticked theirs', () => {
        const again = applyMyTick(checklist, { itemId: bread.id, isDone: true, name: 'Me', now: NOW });
        expect(again.items[1].doneByName).toBe('Giorgi');
    });
});

describe('what stands under a thing', () => {
    it('is who ticked it, or who added it when that was not the author', () => {
        expect(checklistItemNote(checklistItem({ doneAt: NOW.toISOString(), doneByName: 'Ana' }), null)).toEqual({
            key: 'chat.checklist.done-by',
            values: { name: 'Ana' },
        });
        expect(checklistItemNote(checklistItem({ addedByName: 'Ana' }), 'Nino')?.key).toBe('chat.checklist.added-by');
        expect(checklistItemNote(checklistItem({ addedByName: 'Nino' }), 'Nino')).toBeNull();
        // Whoever ticked it has left Baasi.
        expect(checklistItemNote(checklistItem({ doneAt: NOW.toISOString() }), 'Ana')).toBeNull();
    });
});

describe('a list being written', () => {
    it('leaves out empty rows and says the first thing wrong with it', () => {
        expect(checklistDraftItems([' Milk ', '', '  '])).toEqual(['Milk']);
        expect(checklistDraftProblem('Shopping', ['Milk', ''])).toBeNull();
        expect(checklistDraftProblem(' ', ['Milk'])?.key).toBe('chat.checklist.problem.name');
        expect(checklistDraftProblem('a'.repeat(101), ['Milk'])?.key).toBe('chat.checklist.problem.name-too-long');
        expect(checklistDraftProblem('Shopping', [' '])?.key).toBe('chat.checklist.problem.empty');
        expect(checklistDraftProblem('Shopping', ['a'.repeat(201)])?.key).toBe('chat.checklist.problem.item-too-long');
        expect(
            checklistDraftProblem(
                'Shopping',
                Array.from({ length: 51 }, () => 'Milk'),
            ),
        ).toEqual({
            key: 'chat.checklist.problem.full',
            values: { max: CHAT_CHECKLIST_MAX_ITEMS },
        });
    });

    it('adds one thing however often the same text is sent, and a new one for a new text', () => {
        const first = itemToAdd(' Milk ', null, uuid);
        expect(first.text).toBe('Milk');
        expect(itemToAdd('Milk', first, uuid)).toBe(first);
        expect(itemToAdd('Eggs', first, uuid).id).not.toBe(first.id);
    });
});

it('says a list is full in the kit’s words', () => {
    const full = new ChatApiError({
        status: 409,
        code: 'CONFLICT',
        message: 'No',
        details: { reason: ChatChecklistRefusal.FULL },
    });
    expect(describeChecklistError(full, keyTranslate)).toContain('chat.checklist.problem.full');
});
