import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiagramRenderProgress } from './diagram-render-progress';
import type { NoteNodeType } from './note-node/note-node';
import type { TempCursorNodeType } from './temp-cursor-node/temp-cursor-node';

const makeNote = (id: string): NoteNodeType => ({
    id,
    type: 'note',
    position: { x: 0, y: 0 },
    data: {
        note: {
            id,
            content: '',
            x: 0,
            y: 0,
            width: 100,
            height: 100,
            color: '#ffffff',
        },
    },
});

afterEach(() => vi.useRealTimers());

describe('diagram render progress', () => {
    it('counts visible diagram nodes, shows completion, and hides when finished', () => {
        vi.useFakeTimers();
        const first = {
            ...makeNote('one'),
            measured: { width: 100, height: 100 },
        };
        const second = makeNote('two');
        const cursor: TempCursorNodeType = {
            id: 'cursor',
            type: 'temp-cursor',
            position: { x: 0, y: 0 },
            data: {},
        };
        const { rerender } = render(
            <DiagramRenderProgress
                nodes={[
                    first,
                    second,
                    { ...makeNote('hidden'), hidden: true },
                    cursor,
                ]}
                waitingForNodes={false}
            />
        );
        expect(
            screen.getByRole('progressbar').getAttribute('aria-valuenow')
        ).toBe('50');
        expect(screen.getByText('50%')).toBeTruthy();

        rerender(
            <DiagramRenderProgress
                nodes={[
                    first,
                    { ...second, measured: { width: 100, height: 100 } },
                ]}
                waitingForNodes={false}
            />
        );
        expect(
            screen.getByRole('progressbar').getAttribute('aria-valuenow')
        ).toBe('100');
        act(() => vi.advanceTimersByTime(350));
        expect(screen.queryByRole('progressbar')).toBeNull();
        rerender(
            <DiagramRenderProgress
                nodes={[first, second]}
                waitingForNodes={false}
            />
        );
        expect(
            screen.getByRole('progressbar').getAttribute('aria-valuenow')
        ).toBe('50');
    });

    it('uses indeterminate progress while waiting for nodes and hides for an empty diagram', () => {
        const { rerender } = render(
            <DiagramRenderProgress nodes={[]} waitingForNodes />
        );
        expect(
            screen.getByRole('progressbar').hasAttribute('aria-valuenow')
        ).toBe(false);
        rerender(<DiagramRenderProgress nodes={[]} waitingForNodes={false} />);
        expect(screen.queryByRole('progressbar')).toBeNull();
    });
});
