import { useEffect } from 'react';
import { useChartDB } from '@/hooks/use-chartdb';
import { findContainingNoteArea } from '@/lib/utils/area-utils';

export const useNoteParentAreas = (): void => {
    const { notes, areas, updateNote, readonly } = useChartDB();

    useEffect(() => {
        if (readonly) return;

        const timeout = setTimeout(() => {
            notes.forEach((note) => {
                const parentAreaId =
                    findContainingNoteArea(note, areas)?.id ?? null;
                if ((note.parentAreaId ?? null) !== parentAreaId) {
                    void updateNote(
                        note.id,
                        { parentAreaId },
                        { updateHistory: false }
                    );
                }
            });
        }, 300);
        return () => clearTimeout(timeout);
    }, [notes, areas, readonly, updateNote]);
};
