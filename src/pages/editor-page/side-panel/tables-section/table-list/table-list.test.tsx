import React from 'react';
import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactFlowProvider } from '@xyflow/react';
import { TooltipProvider } from '@/components/tooltip/tooltip';
import { ChartDBProvider } from '@/context/chartdb-context/chartdb-provider';
import { DiagramFilterProvider } from '@/context/diagram-filter-context/diagram-filter-provider';
import { useDiagramFilter } from '@/context/diagram-filter-context/use-diagram-filter';
import { DiffProvider } from '@/context/diff-context/diff-provider';
import { RedoUndoStackProvider } from '@/context/history-context/redo-undo-stack-provider';
import { LayoutProvider } from '@/context/layout-context/layout-provider';
import { LocalConfigContext } from '@/context/local-config-context/local-config-context';
import {
    storageContext,
    storageInitialValue,
} from '@/context/storage-context/storage-context';
import { useChartDB } from '@/hooks/use-chartdb';
import { DatabaseType } from '@/lib/domain/database-type';
import type { DBTable } from '@/lib/domain/db-table';
import type { Diagram } from '@/lib/domain/diagram';
import { filterTable } from '@/lib/domain/diagram-filter/filter';
import { TablesSection } from '../tables-section';
import { i18n } from '@/i18n/i18n';
import { TableListItemContent } from './table-list-item/table-list-item-content/table-list-item-content';
import { calcTableHeight, dbTableSchema } from '@/lib/domain/db-table';

const makeTable = (
    id: string,
    parentAreaId: string | null,
    isView = false
): DBTable => ({
    id,
    name: id,
    schema: 'sales',
    parentAreaId,
    isView,
    x: 0,
    y: 0,
    color: '#ffffff',
    fields: [],
    indexes: [],
    createdAt: 0,
});

const diagram: Diagram = {
    id: 'diagram',
    name: 'Diagram',
    databaseType: DatabaseType.POSTGRESQL,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    tables: [
        makeTable('orders', 'area'),
        makeTable('summary', 'area', true),
        { ...makeTable('customers', null), schema: 'finance' },
    ],
    areas: [
        {
            id: 'area',
            name: 'Sales area',
            x: 0,
            y: 0,
            width: 400,
            height: 300,
            color: '#ffffff',
        },
    ],
};

const storage = {
    ...storageInitialValue,
    getDiagramFilter: vi.fn(),
    updateDiagramFilter: vi.fn().mockResolvedValue(undefined),
    getTable: vi.fn(),
    updateTable: vi.fn().mockResolvedValue(undefined),
};

const Harness: React.FC<{ diagramToLoad?: Diagram }> = ({
    diagramToLoad = diagram,
}) => {
    const { loadDiagramFromData, tables } = useChartDB();
    const { filter, removeTablesFromFilter } = useDiagramFilter();
    React.useEffect(
        () => loadDiagramFromData(diagramToLoad),
        [diagramToLoad, loadDiagramFromData]
    );
    return (
        <>
            <TablesSection />
            <output data-testid="visible">
                {tables
                    .filter((table) =>
                        filterTable({
                            table,
                            filter,
                            options: { defaultSchema: 'public' },
                        })
                    )
                    .map((table) => table.id)
                    .join(',')}
            </output>
            <button
                onClick={() =>
                    removeTablesFromFilter({ tableIds: ['customers'] })
                }
            >
                external filter
            </button>
        </>
    );
};

const Wrapper: React.FC<React.PropsWithChildren<{ showViews?: boolean }>> = ({
    children,
    showViews = true,
}) => {
    const config = React.useContext(LocalConfigContext);
    return (
        <LocalConfigContext.Provider
            value={{ ...config, showDBViews: showViews }}
        >
            <storageContext.Provider value={storage}>
                <ReactFlowProvider>
                    <TooltipProvider>
                        <RedoUndoStackProvider>
                            <DiffProvider>
                                <ChartDBProvider>
                                    <DiagramFilterProvider>
                                        <LayoutProvider>
                                            {children}
                                        </LayoutProvider>
                                    </DiagramFilterProvider>
                                </ChartDBProvider>
                            </DiffProvider>
                        </RedoUndoStackProvider>
                    </TooltipProvider>
                </ReactFlowProvider>
            </storageContext.Provider>
        </LocalConfigContext.Provider>
    );
};

beforeEach(async () => {
    await i18n.changeLanguage('en');
    storage.getDiagramFilter.mockReset();
    storage.getDiagramFilter.mockResolvedValue({});
    storage.updateDiagramFilter.mockClear();
    storage.getTable.mockReset();
    storage.updateTable.mockClear();
});

describe('table pane visibility', () => {
    it('groups tables and views by area and keeps hidden tables available', async () => {
        render(<Harness />, { wrapper: Wrapper });
        const area = await screen.findByRole('checkbox', {
            name: 'Sales area',
        });

        const orders = screen.getByRole('checkbox', { name: 'sales.orders' });
        const summary = screen.getByRole('checkbox', { name: 'sales.summary' });
        const customers = screen.getByRole('checkbox', {
            name: 'finance.customers',
        });
        const areaGroup = screen.getByRole('group', { name: 'Sales area' });
        expect(
            within(areaGroup).getByRole('checkbox', { name: 'sales.orders' })
        ).toBe(orders);
        expect(
            within(areaGroup).getByRole('checkbox', { name: 'sales.summary' })
        ).toBe(summary);
        expect(
            within(areaGroup).queryByRole('checkbox', {
                name: 'finance.customers',
            })
        ).toBeNull();
        await waitFor(() => expect(area.hasAttribute('disabled')).toBe(false));
        expect(area.getAttribute('aria-checked')).toBe('true');

        fireEvent.click(orders);
        expect(orders.getAttribute('aria-checked')).toBe('false');
        expect(area.getAttribute('aria-checked')).toBe('mixed');
        expect(screen.getByTestId('visible').textContent).toBe(
            'summary,customers'
        );
        expect(summary.getAttribute('aria-checked')).toBe('true');
        expect(customers.getAttribute('aria-checked')).toBe('true');

        fireEvent.click(area);
        expect(orders.getAttribute('aria-checked')).toBe('true');
        expect(area.getAttribute('aria-checked')).toBe('true');
        fireEvent.click(area);
        expect(orders.getAttribute('aria-checked')).toBe('false');
        expect(summary.getAttribute('aria-checked')).toBe('false');
        expect(screen.getByTestId('visible').textContent).toBe('customers');
        fireEvent.click(area);
        expect(screen.getByTestId('visible').textContent).toBe(
            'orders,summary,customers'
        );
        expect(storage.updateDiagramFilter).toHaveBeenCalled();
    });

    it('changes only search results and explains the mixed area state', async () => {
        render(<Harness />, { wrapper: Wrapper });
        const area = await screen.findByRole('checkbox', {
            name: 'Sales area',
        });
        await waitFor(() => expect(area.hasAttribute('disabled')).toBe(false));
        fireEvent.change(screen.getByPlaceholderText('Filter'), {
            target: { value: 'orders' },
        });
        expect(
            screen.queryByRole('checkbox', { name: 'sales.summary' })
        ).toBeNull();
        fireEvent.click(area);
        expect(screen.getByTestId('visible').textContent).toBe(
            'summary,customers'
        );
        expect(area.getAttribute('aria-checked')).toBe('mixed');
        const description = document.getElementById(
            area.getAttribute('aria-describedby')!
        );
        expect(description?.textContent).toContain(
            '1 of 2 tables and views are checked'
        );
        expect(description?.textContent).toContain(
            'This checkbox changes only listed items.'
        );
        fireEvent.click(area);
        expect(area.getAttribute('aria-checked')).toBe('true');
        fireEvent.change(screen.getByPlaceholderText('Filter'), {
            target: { value: '' },
        });
        fireEvent.click(
            screen.getByRole('checkbox', { name: 'sales.summary' })
        );
        fireEvent.change(screen.getByPlaceholderText('Filter'), {
            target: { value: 'orders' },
        });
        expect(area.getAttribute('aria-checked')).toBe('mixed');
        fireEvent.click(area);
        expect(area.getAttribute('aria-checked')).toBe('false');
        expect(screen.getByTestId('visible').textContent).toBe('customers');
        fireEvent.click(area);
        expect(area.getAttribute('aria-checked')).toBe('mixed');
        expect(screen.getByTestId('visible').textContent).toBe(
            'orders,customers'
        );
    });

    it('reflects external filtering and expands and collapses area groups', async () => {
        render(<Harness />, { wrapper: Wrapper });
        await waitFor(() =>
            expect(
                screen
                    .getByRole('checkbox', { name: 'finance.customers' })
                    .hasAttribute('disabled')
            ).toBe(false)
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'external filter' })
        );
        expect(
            screen
                .getByRole('checkbox', { name: 'finance.customers' })
                .getAttribute('aria-checked')
        ).toBe('false');
        const expander = screen.getByRole('button', { name: 'Sales area' });
        fireEvent.click(expander);
        expect(expander.getAttribute('aria-expanded')).toBe('false');
        expect(
            screen.queryByRole('checkbox', { name: 'sales.orders' })
        ).toBeNull();
        fireEvent.click(expander);
        expect(
            screen.getByRole('checkbox', { name: 'sales.orders' })
        ).toBeTruthy();
    });

    it('respects stored schema filters when changing individual visibility', async () => {
        storage.getDiagramFilter.mockResolvedValue({ schemaIds: ['sales'] });
        render(<Harness />, { wrapper: Wrapper });
        const orders = await screen.findByRole('checkbox', {
            name: 'sales.orders',
        });
        await waitFor(() =>
            expect(orders.hasAttribute('disabled')).toBe(false)
        );
        expect(
            screen
                .getByRole('checkbox', { name: 'finance.customers' })
                .getAttribute('aria-checked')
        ).toBe('false');
        fireEvent.click(orders);
        expect(screen.getByTestId('visible').textContent).toBe('summary');
        expect(
            screen
                .getByRole('checkbox', { name: 'Sales area' })
                .getAttribute('aria-checked')
        ).toBe('mixed');
        fireEvent.click(orders);
        expect(screen.getByTestId('visible').textContent).toBe(
            'orders,summary'
        );
    });

    it('uses the same filtered behavior for the No Area group', async () => {
        const ungroupedDiagram: Diagram = {
            ...diagram,
            areas: [],
            tables: [
                makeTable('orders', null),
                makeTable('summary', null, true),
            ],
        };
        render(<Harness diagramToLoad={ungroupedDiagram} />, {
            wrapper: Wrapper,
        });
        const group = await screen.findByRole('checkbox', { name: 'No Area' });
        await waitFor(() => expect(group.hasAttribute('disabled')).toBe(false));
        fireEvent.change(screen.getByPlaceholderText('Filter'), {
            target: { value: 'orders' },
        });
        fireEvent.click(group);
        expect(group.getAttribute('aria-checked')).toBe('mixed');
        expect(screen.getByTestId('visible').textContent).toBe('summary');
        expect(
            document.getElementById(group.getAttribute('aria-describedby')!)
                ?.textContent
        ).toContain('1 of 2 tables and views are checked');
        fireEvent.click(group);
        expect(group.getAttribute('aria-checked')).toBe('true');
    });

    it('does not change views omitted by the Database Views setting', async () => {
        const WithoutViews: React.FC<React.PropsWithChildren> = ({
            children,
        }) => <Wrapper showViews={false}>{children}</Wrapper>;
        render(<Harness />, { wrapper: WithoutViews });
        const area = await screen.findByRole('checkbox', {
            name: 'Sales area',
        });
        await waitFor(() => expect(area.hasAttribute('disabled')).toBe(false));
        expect(
            screen.queryByRole('checkbox', { name: 'sales.summary' })
        ).toBeNull();
        fireEvent.click(area);
        expect(area.getAttribute('aria-checked')).toBe('mixed');
        expect(screen.getByTestId('visible').textContent).toBe(
            'summary,customers'
        );
        fireEvent.click(area);
        expect(area.getAttribute('aria-checked')).toBe('true');
    });

    it('can hide and restore ungrouped tables and recover when all are hidden', async () => {
        render(<Harness />, { wrapper: Wrapper });
        const area = await screen.findByRole('checkbox', {
            name: 'Sales area',
        });
        await waitFor(() => expect(area.hasAttribute('disabled')).toBe(false));
        const ungrouped = screen.getByRole('checkbox', {
            name: 'No Area',
        });
        fireEvent.click(ungrouped);
        fireEvent.click(area);
        expect(screen.getByTestId('visible').textContent).toBe('');
        expect(
            screen.getByRole('checkbox', { name: 'finance.customers' })
        ).toBeTruthy();
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Show all',
            })
        );
        expect(screen.getByTestId('visible').textContent).toBe(
            'orders,summary,customers'
        );
    });
});

describe('field visibility', () => {
    const table: DBTable = {
        ...makeTable('orders', null),
        fields: ['id', 'total'].map((name) => ({
            id: name,
            name,
            type: { id: 'integer', name: 'integer' },
            primaryKey: name === 'id',
            unique: false,
            nullable: false,
            createdAt: 0,
        })),
    };
    const fieldDiagram: Diagram = { ...diagram, tables: [table], areas: [] };

    const FieldHarness = () => {
        const { loadDiagramFromData, tables } = useChartDB();
        React.useEffect(() => {
            loadDiagramFromData(fieldDiagram);
        }, [loadDiagramFromData]);
        const currentTable = tables[0];
        return currentTable ? (
            <>
                <TableListItemContent table={currentTable} />
                <output data-testid="field-state">
                    {currentTable.fields
                        .map((field) => `${field.name}:${!!field.hidden}`)
                        .join(',')}
                </output>
            </>
        ) : null;
    };

    it('toggles individual fields and all fields without collapsing the list', async () => {
        storage.getTable.mockResolvedValue(table);
        render(<FieldHarness />, { wrapper: Wrapper });
        const all = await screen.findByRole('checkbox', {
            name: 'Show all fields on diagram',
        });
        const id = screen.getByRole('checkbox', {
            name: 'Show id on diagram',
        });
        const total = screen.getByRole('checkbox', {
            name: 'Show total on diagram',
        });
        fireEvent.click(id);
        expect(id.getAttribute('aria-checked')).toBe('false');
        expect(all.getAttribute('aria-checked')).toBe('mixed');
        expect(total.getAttribute('aria-checked')).toBe('true');
        expect(screen.getByTestId('field-state').textContent).toBe(
            'id:true,total:false'
        );
        await waitFor(() =>
            expect(storage.updateTable).toHaveBeenCalledWith(
                expect.objectContaining({
                    id: 'orders',
                    attributes: expect.objectContaining({
                        fields: [
                            expect.objectContaining({ id: 'id', hidden: true }),
                            expect.objectContaining({ id: 'total' }),
                        ],
                    }),
                })
            )
        );
        fireEvent.click(all);
        expect(all.getAttribute('aria-checked')).toBe('true');
        fireEvent.click(all);
        expect(all.getAttribute('aria-checked')).toBe('false');
        expect(screen.getByTestId('field-state').textContent).toBe(
            'id:true,total:true'
        );
        expect(storage.updateTable).toHaveBeenCalledWith(
            expect.objectContaining({
                id: 'orders',
                attributes: {
                    fields: [
                        expect.objectContaining({ id: 'id', hidden: true }),
                        expect.objectContaining({ id: 'total', hidden: true }),
                    ],
                },
            })
        );
        expect(
            screen.getByRole('checkbox', { name: 'Show id on diagram' })
        ).toBeTruthy();
        fireEvent.click(all);
        expect(screen.getByTestId('field-state').textContent).toBe(
            'id:false,total:false'
        );
    });

    it('preserves hidden settings through schema parsing and table sizing', () => {
        const hidden = {
            ...table,
            fields: table.fields.map((field) => ({ ...field, hidden: true })),
        };
        expect(dbTableSchema.parse(hidden).fields[0].hidden).toBe(true);
        expect(calcTableHeight(hidden)).toBe(42);
        expect(calcTableHeight(table)).toBe(106);
    });
});
