import React from 'react';
import {
    act,
    fireEvent,
    render,
    renderHook,
    screen,
    waitFor,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChartDBProvider } from '../chartdb-provider';
import { DiffProvider } from '@/context/diff-context/diff-provider';
import { RedoUndoStackProvider } from '@/context/history-context/redo-undo-stack-provider';
import {
    storageContext,
    storageInitialValue,
} from '@/context/storage-context/storage-context';
import { useChartDB } from '@/hooks/use-chartdb';
import { useUpdateTableField } from '@/hooks/use-update-table-field';
import { DatabaseType } from '@/lib/domain/database-type';
import type { DBField } from '@/lib/domain/db-field';
import type { DBTable } from '@/lib/domain/db-table';
import type { Diagram } from '@/lib/domain/diagram';
import { TableFieldPopover } from '@/pages/editor-page/side-panel/tables-section/table-list/table-list-item/table-list-item-content/table-field/table-field-modal/table-field-modal';
import { TableNodeField } from '@/pages/editor-page/canvas/table-node/table-node-field';
import { ReactFlowProvider } from '@xyflow/react';

const field: DBField = {
    id: 'field',
    name: 'amount',
    type: { id: 'decimal(12,2)', name: 'decimal(12,2)' },
    primaryKey: false,
    unique: false,
    nullable: true,
    createdAt: 0,
};
const table: DBTable = {
    id: 'table',
    name: 'amounts',
    x: 0,
    y: 0,
    fields: [field],
    indexes: [],
    color: '#ffffff',
    isView: false,
    createdAt: 0,
};
const diagram: Diagram = {
    id: 'diagram',
    name: 'Diagram',
    databaseType: DatabaseType.DATABRICKS,
    tables: [table],
    createdAt: new Date(0),
    updatedAt: new Date(0),
};
const storage = {
    ...storageInitialValue,
    getTable: vi.fn().mockResolvedValue(table),
    updateTable: vi.fn().mockResolvedValue(undefined),
    updateDiagram: vi.fn().mockResolvedValue(undefined),
};
const Wrapper: React.FC<React.PropsWithChildren> = ({ children }) => (
    <storageContext.Provider value={storage}>
        <RedoUndoStackProvider>
            <DiffProvider>
                <ChartDBProvider>{children}</ChartDBProvider>
            </DiffProvider>
        </RedoUndoStackProvider>
    </storageContext.Provider>
);

describe('Databricks decimal editing', () => {
    it('shows precision and scale in brackets on the diagram', () => {
        const CanvasField = () => {
            const { loadDiagramFromData, tables } = useChartDB();
            React.useEffect(() => {
                loadDiagramFromData(diagram);
            }, [loadDiagramFromData]);
            const currentField = tables[0]?.fields[0];
            return currentField ? (
                <TableNodeField
                    tableNodeId="table"
                    field={currentField}
                    focused={false}
                    highlighted={false}
                    visible
                    isConnectable={false}
                />
            ) : null;
        };
        render(
            <ReactFlowProvider>
                <CanvasField />
            </ReactFlowProvider>,
            { wrapper: Wrapper }
        );
        expect(screen.getByText('decimal(12, 2)?')).toBeTruthy();
    });

    it('normalizes previously stored decimals and persists edits without losing their type', async () => {
        const { result } = renderHook(() => useChartDB(), { wrapper: Wrapper });
        act(() => result.current.loadDiagramFromData(diagram));
        expect(result.current.tables[0].fields[0]).toMatchObject({
            type: { id: 'decimal', name: 'decimal' },
            precision: 12,
            scale: 2,
        });

        await act(async () => {
            await result.current.updateField('table', 'field', { scale: 0 });
        });
        expect(storage.updateTable).toHaveBeenLastCalledWith({
            id: 'table',
            attributes: expect.objectContaining({
                fields: [
                    expect.objectContaining({
                        type: { id: 'decimal', name: 'decimal' },
                        precision: 12,
                        scale: 0,
                    }),
                ],
            }),
        });
    });

    it('validates typed decimal arguments and retains a zero scale', () => {
        const updated = vi.fn();
        const decimal = {
            ...field,
            type: { id: 'decimal', name: 'decimal' },
            precision: 12,
            scale: 0,
        };
        const { result } = renderHook(
            () => {
                const chart = useChartDB();
                return {
                    chart,
                    editor: useUpdateTableField(table, decimal, updated),
                };
            },
            { wrapper: Wrapper }
        );
        act(() => result.current.chart.loadDiagramFromData(diagram));
        expect(result.current.editor.generateFieldSuffix('decimal')).toBe(
            '(12, 0)'
        );
        act(() => result.current.editor.handleDataTypeChange('decimal'));
        expect(updated).toHaveBeenLastCalledWith(
            expect.objectContaining({ precision: 12, scale: 0 })
        );
        updated.mockClear();
        act(() =>
            result.current.editor.handleDataTypeChange('decimal', [
                'decimal(12,13)',
                '12',
                '13',
            ])
        );
        expect(updated).not.toHaveBeenCalled();
        act(() =>
            result.current.editor.handleDataTypeChange('decimal', [
                'decimal(39,0)',
                '39',
                '0',
            ])
        );
        expect(updated).not.toHaveBeenCalled();
    });

    it('uses Databricks defaults when selecting a new decimal type', () => {
        const updated = vi.fn();
        const stringField: DBField = {
            ...field,
            type: { id: 'string', name: 'string' },
        };
        const { result } = renderHook(
            () => {
                const chart = useChartDB();
                return {
                    chart,
                    editor: useUpdateTableField(table, stringField, updated),
                };
            },
            { wrapper: Wrapper }
        );
        act(() => result.current.chart.loadDiagramFromData(diagram));
        act(() => result.current.editor.handleDataTypeChange('decimal'));
        expect(updated).toHaveBeenCalledWith(
            expect.objectContaining({ precision: 10, scale: 0 })
        );
    });

    it('allows valid precision and scale in the field popover and reports invalid values', async () => {
        const updated = vi.fn();
        const decimal = {
            ...field,
            type: { id: 'decimal', name: 'decimal' },
            precision: 12,
            scale: 2,
        };
        render(
            <TableFieldPopover
                field={decimal}
                table={table}
                databaseType={DatabaseType.DATABRICKS}
                updateField={updated}
                removeField={vi.fn()}
                open
            />,
            { wrapper: Wrapper }
        );
        const precision = screen.getByLabelText(/field_actions.precision/);
        const scale = screen.getByLabelText(/field_actions.scale/);
        expect(precision.getAttribute('min')).toBe('1');
        expect(precision.getAttribute('max')).toBe('38');
        expect(scale.getAttribute('max')).toBe('12');
        fireEvent.change(scale, { target: { value: '13' } });
        expect(screen.getByRole('alert').textContent).toContain('1–38');
        await new Promise((resolve) => setTimeout(resolve, 250));
        expect(updated).not.toHaveBeenCalled();
        fireEvent.change(scale, { target: { value: '0' } });
        await waitFor(() =>
            expect(updated).toHaveBeenCalledWith(
                expect.objectContaining({ precision: 12, scale: 0 })
            )
        );
    });
});
