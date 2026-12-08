import { describe, expect, it } from 'vitest';

import { inboxDraftText } from './draft.js';

const draft = (text: string): { text: string; updatedAt: string } => ({ text, updatedAt: '2026-12-08T10:00:00.000Z' });

describe('inboxDraftText', () => {
    it('names a kept draft on one line', () => {
        expect(inboxDraftText({ isRequest: false, draft: draft('  first line\n\nsecond   line ') })).toBe(
            'first line second line',
        );
    });

    it('names nothing without a draft, from a server older than drafts, or for blank text', () => {
        expect(inboxDraftText({ isRequest: false, draft: null })).toBeNull();
        expect(inboxDraftText({ isRequest: false })).toBeNull();
        expect(inboxDraftText({ isRequest: false, draft: draft(' \n ') })).toBeNull();
    });

    it('names nothing for a request, or for the conversation open beside the inbox', () => {
        expect(inboxDraftText({ isRequest: true, draft: draft('hello') })).toBeNull();
        expect(inboxDraftText({ isRequest: false, draft: draft('hello') }, { isOpen: true })).toBeNull();
    });
});
