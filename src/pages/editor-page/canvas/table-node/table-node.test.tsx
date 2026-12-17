import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NodeProps } from '@xyflow/react';
import type { DBTable } from '@/lib/domain/db-table';
import { TooltipProvider } from '@/components/tooltip/tooltip';
import { TableNode, type TableNodeType } from './table-node';

vi.mock('@xyflow/react', () => ({
    Handle: ({ id }: { id: string }) => <span data-testid={id} />,
    NodeResizer: () => null,
    Position: { Left: 'left', Right: 'right', Top: 'top' },
    useConnection: () => ({ inProgress: false }),
    useStore: () => [],
    useUpdateNodeInternals: () => vi.fn(),
}));

vi.mock('@/hooks/use-chartdb', () => ({
    useChartDB: () => ({
        updateTable: vi.fn(),
        relationships: [],
        readonly: false,
    }),
}));
vi.mock('@/hooks/use-layout', () => ({
    useLayout: () => ({
        openTableFromSidebar: vi.fn(),
        selectSidebarSection: vi.fn(),
        closeAllTablesInSidebar: vi.fn(),
    }),
}));
vi.mock('@/hooks/use-canvas', () => ({
    useCanvas: () => ({
        setEditTableModeTable: vi.fn(),
        setHoveringTableId: vi.fn(),
        showCreateRelationshipNode: vi.fn(),
    }),
}));
vi.mock('@/context/diff-context/use-diff', () => {
    const diff = {
        getTableNewName: () => null,
        getTableNewColor: () => null,
        checkIfTableHasChange: () => false,
        checkIfNewTable: () => false,
        checkIfTableRemoved: () => false,
    };
    return { useDiff: () => diff };
});
vi.mock('./table-node-field', () => ({
    LEFT_HANDLE_ID_PREFIX: 'left_rel_',
    RIGHT_HANDLE_ID_PREFIX: 'right_rel_',
    TARGET_ID_PREFIX: 'target_rel_',
    TableNodeField: ({ field }: { field: { name: string } }) => (
        <span>{field.name}</span>
    ),
}));
vi.mock('./table-node-context-menu', () => ({
    TableNodeContextMenu: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock('./table-node-dependency-indicator', () => ({
    TableNodeDependencyIndicator: () => null,
}));
vi.mock('./table-node-status/table-node-status', () => ({
    TableNodeStatus: () => null,
}));
vi.mock('./table-edit-mode/table-edit-mode', () => ({
    TableEditMode: () => null,
}));

describe('table node field visibility', () => {
    it('hides selected fields but retains relationship handles, and restores them', () => {
        const table: DBTable = {
            id: 'table',
            name: 'orders',
            x: 0,
            y: 0,
            color: '#ffffff',
            isView: false,
            createdAt: 0,
            indexes: [],
            fields: [
                {
                    id: 'id',
                    name: 'order_id',
                    type: { id: 'int', name: 'int' },
                    primaryKey: true,
                    unique: true,
                    nullable: false,
                    createdAt: 0,
                    hidden: true,
                },
                {
                    id: 'total',
                    name: 'order_total',
                    type: { id: 'int', name: 'int' },
                    primaryKey: false,
                    unique: false,
                    nullable: false,
                    createdAt: 0,
                },
            ],
        };
        const props: NodeProps<TableNodeType> = {
            id: table.id,
            type: 'table',
            data: {
                table,
                isOverlapping: false,
                targetEdgeCounts: { id: 2 },
            },
            dragging: false,
            zIndex: 0,
            selectable: true,
            deletable: true,
            selected: false,
            draggable: true,
            isConnectable: true,
            positionAbsoluteX: 0,
            positionAbsoluteY: 0,
        };
        const { rerender } = render(
            <TooltipProvider>
                <TableNode {...props} />
            </TooltipProvider>
        );
        expect(screen.queryByText('order_id')).toBeNull();
        expect(screen.getByText('order_total')).toBeTruthy();
        expect(screen.getByTestId('left_rel_id')).toBeTruthy();
        expect(screen.getByTestId('target_rel_0_id')).toBeTruthy();
        expect(screen.getByTestId('target_rel_1_id')).toBeTruthy();

        rerender(
            <TooltipProvider>
                <TableNode
                    {...props}
                    data={{
                        ...props.data,
                        table: {
                            ...table,
                            fields: table.fields.map((field) => ({
                                ...field,
                                hidden: false,
                            })),
                        },
                    }}
                />
            </TooltipProvider>
        );
        expect(screen.getByText('order_id')).toBeTruthy();
        expect(screen.queryByTestId('left_rel_id')).toBeNull();
    });
});
