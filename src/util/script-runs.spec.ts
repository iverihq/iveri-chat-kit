import { describe, expect, it } from 'vitest';

import { scriptRuns } from './script-runs.js';

describe('scriptRuns', () => {
    it('cuts a Russian notice where a Georgian name ends', () => {
        expect(scriptRuns('ნინო ბერიძე закрепил(а) сообщение')).toEqual(['ნინო ბერიძე ', 'закрепил(а) сообщение']);
    });

    it('keeps one run for one script, with its spaces, digits and punctuation', () => {
        expect(scriptRuns('Проголосовали 2 человека.')).toEqual(['Проголосовали 2 человека.']);
    });

    it('cuts Latin, Cyrillic and Georgian apart in one preview', () => {
        expect(scriptRuns('Giorgi Bakradze: Опрос: რა წავიღოთ?')).toEqual([
            'Giorgi Bakradze: ',
            'Опрос: ',
            'რა წავიღოთ?',
        ]);
    });

    it('puts leading punctuation with the first word and never cuts inside a word', () => {
        expect(scriptRuns('«Анна» и @nino')).toEqual(['«Анна» и @', 'nino']);
    });

    it('joins back to the input, emoji included', () => {
        const text = '👍 Luka Tsereteli, მარიამ გელაშვილი, Анна Ковалева 🙏';
        expect(scriptRuns(text).join('')).toBe(text);
    });

    it('keeps upper-cased Georgian (Mtavruli) with the rest of the Georgian', () => {
        expect(scriptRuns('ᲒᲐᲛᲝᲙᲘᲗᲮᲕᲐ რა?')).toEqual(['ᲒᲐᲛᲝᲙᲘᲗᲮᲕᲐ რა?']);
    });

    it('answers nothing for an empty string', () => {
        expect(scriptRuns('')).toEqual([]);
    });
});
