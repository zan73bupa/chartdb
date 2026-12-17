import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChartDBProvider } from '../chartdb-provider';
import { DiffProvider } from '@/context/diff-context/diff-provider';
import { HistoryProvider } from '@/context/history-context/history-provider';
import { RedoUndoStackProvider } from '@/context/history-context/redo-undo-stack-provider';
import {
    storageContext,
    storageInitialValue,
} from '@/context/storage-context/storage-context';
import { useChartDB } from '@/hooks/use-chartdb';
import { useHistory } from '@/hooks/use-history';
import { DatabaseType } from '@/lib/domain/database-type';
import type { Diagram } from '@/lib/domain/diagram';
import { cloneDiagram } from '@/lib/clone';
import { useNoteParentAreas } from '@/pages/editor-page/canvas/hooks/use-note-parent-areas';

const diagram: Diagram = {
    id: 'diagram',
    name: 'Diagram',
    databaseType: DatabaseType.POSTGRESQL,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    areas: [
        {
            id: 'area',
            name: 'Area',
            x: 10,
            y: 20,
            width: 400,
            height: 300,
            color: '#ffffff',
        },
    ],
    notes: [
        {
            id: 'attached',
            content: 'attached',
            x: 30,
            y: 50,
            width: 200,
            height: 150,
            color: '#ffffff',
            parentAreaId: 'area',
        },
        {
            id: 'free',
            content: 'free',
            x: 40,
            y: 60,
            width: 200,
            height: 150,
            color: '#ffffff',
        },
    ],
};

const storage = {
    ...storageInitialValue,
    addArea: vi.fn().mockResolvedValue(undefined),
    deleteArea: vi.fn().mockResolvedValue(undefined),
    updateArea: vi.fn().mockResolvedValue(undefined),
    updateNote: vi.fn().mockResolvedValue(undefined),
    updateDiagram: vi.fn().mockResolvedValue(undefined),
};

const Wrapper: React.FC<React.PropsWithChildren> = ({ children }) => (
    <storageContext.Provider value={storage}>
        <RedoUndoStackProvider>
            <DiffProvider>
                <ChartDBProvider>
                    <HistoryProvider>{children}</HistoryProvider>
                </ChartDBProvider>
            </DiffProvider>
        </RedoUndoStackProvider>
    </storageContext.Provider>
);

describe('notes assigned to areas', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('remaps the parent area when duplicating a diagram', () => {
        let nextId = 0;
        const cloned = cloneDiagram(diagram, {
            generateId: () => `new-${++nextId}`,
        }).diagram;
        expect(cloned.notes?.[0].parentAreaId).toBe(cloned.areas?.[0].id);
        expect(cloned.notes?.[0].parentAreaId).not.toBe('area');
    });

    it('moves attached notes with the area and restores them on undo and redo', async () => {
        const { result } = renderHook(
            () => ({ chart: useChartDB(), history: useHistory() }),
            { wrapper: Wrapper }
        );
        act(() => result.current.chart.loadDiagramFromData(diagram));

        await act(async () => {
            await result.current.chart.updateArea('area', { x: 110, y: 70 });
        });
        expect(result.current.chart.notes[0]).toMatchObject({ x: 130, y: 100 });
        expect(result.current.chart.notes[1]).toMatchObject({ x: 40, y: 60 });
        expect(storage.updateNote).toHaveBeenCalledWith({
            id: 'attached',
            attributes: { x: 130, y: 100 },
        });

        await act(async () => result.current.history.undo());
        expect(result.current.chart.notes[0]).toMatchObject({ x: 30, y: 50 });
        await act(async () => result.current.history.redo());
        expect(result.current.chart.notes[0]).toMatchObject({ x: 130, y: 100 });
    });

    it('detaches notes when an area is deleted and restores membership on undo', async () => {
        const { result } = renderHook(
            () => ({ chart: useChartDB(), history: useHistory() }),
            { wrapper: Wrapper }
        );
        act(() => result.current.chart.loadDiagramFromData(diagram));

        await act(async () => result.current.chart.removeArea('area'));
        expect(result.current.chart.notes[0].parentAreaId).toBeNull();
        await act(async () => result.current.history.undo());
        expect(result.current.chart.notes[0].parentAreaId).toBe('area');
        await act(async () => result.current.history.redo());
        expect(result.current.chart.notes[0].parentAreaId).toBeNull();
    });

    it('links and unlinks moved notes and reconciles membership on undo and redo', async () => {
        vi.useFakeTimers();
        const { result } = renderHook(
            () => {
                useNoteParentAreas();
                return { chart: useChartDB(), history: useHistory() };
            },
            { wrapper: Wrapper }
        );
        act(() =>
            result.current.chart.loadDiagramFromData({
                ...diagram,
                notes: [{ ...diagram.notes![1], x: 600, y: 50 }],
            })
        );
        await act(async () => vi.advanceTimersByTimeAsync(300));

        await act(async () =>
            result.current.chart.updateNote('free', { x: 30, y: 50 })
        );
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.chart.notes[0].parentAreaId).toBe('area');
        expect(storage.updateNote).toHaveBeenCalledWith({
            id: 'free',
            attributes: { parentAreaId: 'area' },
        });

        await act(async () =>
            result.current.chart.updateArea('area', { x: 110, y: 70 })
        );
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.chart.notes[0]).toMatchObject({
            x: 130,
            y: 100,
            parentAreaId: 'area',
        });

        await act(async () =>
            result.current.chart.updateNote('free', { x: 600 })
        );
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.chart.notes[0].parentAreaId).toBeNull();
        await act(async () => result.current.history.undo());
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.chart.notes[0]).toMatchObject({
            x: 130,
            parentAreaId: 'area',
        });
        await act(async () => result.current.history.redo());
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.chart.notes[0]).toMatchObject({
            x: 600,
            parentAreaId: null,
        });
    });

    it('uses full containment and the topmost area when notes or areas resize', async () => {
        vi.useFakeTimers();
        const { result } = renderHook(
            () => {
                useNoteParentAreas();
                return useChartDB();
            },
            { wrapper: Wrapper }
        );
        act(() =>
            result.current.loadDiagramFromData({
                ...diagram,
                areas: [
                    diagram.areas![0],
                    { ...diagram.areas![0], id: 'top', name: 'Top', order: 1 },
                ],
                notes: [{ ...diagram.notes![1], x: 30, y: 50 }],
            })
        );
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.notes[0].parentAreaId).toBe('top');

        await act(async () => result.current.updateArea('top', { width: 200 }));
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.notes[0].parentAreaId).toBe('area');

        await act(async () =>
            result.current.updateNote('free', { width: 390 })
        );
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.notes[0].parentAreaId).toBeNull();

        await act(async () => result.current.updateArea('top', { width: 500 }));
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.notes[0].parentAreaId).toBe('top');
    });

    it('does not apply an outdated containment check after a rapid move', async () => {
        vi.useFakeTimers();
        const { result } = renderHook(
            () => {
                useNoteParentAreas();
                return useChartDB();
            },
            { wrapper: Wrapper }
        );
        act(() =>
            result.current.loadDiagramFromData({
                ...diagram,
                notes: [{ ...diagram.notes![1], x: 600, y: 50 }],
            })
        );
        await act(async () =>
            result.current.updateNote('free', { x: 30, y: 50 })
        );
        await act(async () => vi.advanceTimersByTimeAsync(200));
        await act(async () => result.current.updateNote('free', { x: 600 }));
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.notes[0].parentAreaId ?? null).toBeNull();
    });

    it('does not change note assignments in read-only mode', async () => {
        vi.useFakeTimers();
        const ReadonlyWrapper: React.FC<React.PropsWithChildren> = ({
            children,
        }) => (
            <storageContext.Provider value={storage}>
                <RedoUndoStackProvider>
                    <DiffProvider>
                        <ChartDBProvider readonly>
                            <HistoryProvider>{children}</HistoryProvider>
                        </ChartDBProvider>
                    </DiffProvider>
                </RedoUndoStackProvider>
            </storageContext.Provider>
        );
        const { result } = renderHook(
            () => {
                useNoteParentAreas();
                return useChartDB();
            },
            { wrapper: ReadonlyWrapper }
        );
        act(() => result.current.loadDiagramFromData(diagram));
        await act(async () => vi.advanceTimersByTimeAsync(300));
        expect(result.current.notes[1].parentAreaId).toBeUndefined();
    });
});
