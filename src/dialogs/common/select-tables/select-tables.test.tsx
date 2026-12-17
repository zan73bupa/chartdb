import React from 'react';
import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from '@/components/dialog/dialog';
import type { DatabaseMetadata } from '@/lib/data/import-metadata/metadata-types/database-metadata';
import { SelectTables } from './select-tables';

describe('SelectTables', () => {
    it('shows views once and allows selecting them separately from tables', async () => {
        const metadata: DatabaseMetadata = {
            database_name: 'main',
            version: '',
            tables: [
                { schema: 'sales', table: 'orders' },
                { schema: 'sales', table: 'orders_view' },
            ],
            views: [{ schema: 'sales', view_name: 'orders_view' }],
            columns: [],
            fk_info: [],
            pk_info: [],
            indexes: [],
        };
        const onImport = vi.fn().mockResolvedValue(undefined);
        render(
            <Dialog open>
                <SelectTables
                    databaseMetadata={metadata}
                    onImport={onImport}
                    onBack={vi.fn()}
                />
            </Dialog>
        );

        expect(
            screen.getByText(
                '1 table and 1 view found. Choose which ones to import.'
            )
        ).toBeTruthy();
        expect(screen.queryByText('orders_view')).toBeNull();
        fireEvent.click(screen.getAllByRole('checkbox')[1]);
        expect(screen.getAllByText('orders_view')).toHaveLength(1);
        const viewRow = screen.getByText('orders_view').closest('div');
        if (!viewRow) throw new Error('Expected view row');
        fireEvent.click(within(viewRow).getByRole('checkbox'));
        fireEvent.click(
            screen.getByRole('button', { name: /Import 2 Tables/i })
        );
        await waitFor(() =>
            expect(onImport).toHaveBeenCalledWith({
                databaseMetadata: metadata,
                selectedTables: [
                    { schema: 'sales', table: 'orders', type: 'table' },
                    { schema: 'sales', table: 'orders_view', type: 'view' },
                ],
            })
        );
    });
});
