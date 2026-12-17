import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Accordion } from '@/components/accordion/accordion';
import { Checkbox } from '@/components/checkbox/checkbox';
import { TableListItem } from './table-list-item/table-list-item';
import type { DBTable } from '@/lib/domain/db-table';
import { useLayout } from '@/hooks/use-layout';
import {
    closestCenter,
    DndContext,
    type DragEndEvent,
    PointerSensor,
    useSensor,
    useSensors,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useChartDB } from '@/hooks/use-chartdb';
import { useDiagramFilter } from '@/context/diagram-filter-context/use-diagram-filter';
import { filterTable } from '@/lib/domain/diagram-filter/filter';
import { defaultSchemas } from '@/lib/data/default-schemas';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export interface TableListProps {
    tables: DBTable[];
}

const compareTables = (a: DBTable, b: DBTable): number => {
    if (a.order != null && b.order == null) return -1;
    if (a.order == null && b.order != null) return 1;
    if (a.order != null && b.order != null) return a.order - b.order;
    if (a.isView !== b.isView) return a.isView ? 1 : -1;
    return a.name.localeCompare(b.name);
};

export const TableList: React.FC<TableListProps> = ({ tables }) => {
    const {
        tables: allTables,
        areas,
        databaseType,
        updateTablesState,
    } = useChartDB();
    const { filter, loading, addTablesToFilter, removeTablesFromFilter } =
        useDiagramFilter();
    const { t } = useTranslation();
    const descriptionPrefix = useId();
    const { openTableFromSidebar, openedTableInSidebar } = useLayout();
    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
        () => new Set()
    );
    const lastOpenedTable = React.useRef<string | null>(null);

    const groups = useMemo(() => {
        const areaIds = new Set(areas.map((area) => area.id));
        const groupsById = new Map(
            areas.map((area) => [
                `area:${area.id}`,
                {
                    id: `area:${area.id}`,
                    name: area.name,
                    all: [] as DBTable[],
                    shown: [] as DBTable[],
                },
            ])
        );
        const ungrouped = {
            id: 'ungrouped',
            name: t('table_node_context_menu.no_area'),
            all: [] as DBTable[],
            shown: [] as DBTable[],
        };
        const shownIds = new Set(tables.map((table) => table.id));

        for (const table of allTables) {
            const group =
                table.parentAreaId && areaIds.has(table.parentAreaId)
                    ? groupsById.get(`area:${table.parentAreaId}`)!
                    : ungrouped;
            group.all.push(table);
            if (shownIds.has(table.id)) group.shown.push(table);
        }

        return [...groupsById.values(), ungrouped]
            .filter((group) => group.shown.length > 0)
            .map((group) => ({
                ...group,
                all: group.all.sort(compareTables),
                shown: group.shown.sort(compareTables),
            }));
    }, [areas, allTables, tables, t]);

    const openedGroupId = groups.find((group) =>
        group.shown.some((table) => table.id === openedTableInSidebar)
    )?.id;

    useEffect(() => {
        if (!openedTableInSidebar || !openedGroupId) return;
        setCollapsedGroups((current) => {
            if (!current.has(openedGroupId)) return current;
            const next = new Set(current);
            next.delete(openedGroupId);
            return next;
        });
    }, [openedTableInSidebar, openedGroupId]);

    const refs = useMemo(
        () =>
            tables.reduce(
                (acc, table) => {
                    acc[table.id] = React.createRef();
                    return acc;
                },
                {} as Record<string, React.RefObject<HTMLDivElement>>
            ),
        [tables]
    );

    const handleScrollToTable = useCallback(() => {
        if (
            openedTableInSidebar &&
            lastOpenedTable.current !== openedTableInSidebar
        ) {
            const element = refs[openedTableInSidebar]?.current;
            if (element) {
                lastOpenedTable.current = openedTableInSidebar;
                element.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    }, [refs, openedTableInSidebar]);

    const sensors = useSensors(useSensor(PointerSensor));
    const handleDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return;
        const group = groups.find((item) =>
            item.all.some((table) => table.id === active.id)
        );
        if (!group) return;
        const oldIndex = group.all.findIndex((table) => table.id === active.id);
        const newIndex = group.all.findIndex((table) => table.id === over.id);
        if (newIndex < 0) return;
        const orders = new Map(
            arrayMove(group.all, oldIndex, newIndex).map((table, index) => [
                table.id,
                index,
            ])
        );
        updateTablesState((current) =>
            current.map((table) =>
                orders.has(table.id)
                    ? { id: table.id, order: orders.get(table.id) }
                    : { id: table.id }
            )
        );
    };

    const isVisible = useCallback(
        (table: DBTable) =>
            filterTable({
                table,
                filter,
                options: { defaultSchema: defaultSchemas[databaseType] },
            }),
        [filter, databaseType]
    );
    const setVisibility = useCallback(
        (tableIds: string[], visible: boolean) => {
            if (visible) addTablesToFilter({ tableIds });
            else removeTablesFromFilter({ tableIds });
        },
        [addTablesToFilter, removeTablesFromFilter]
    );

    return (
        <Accordion
            type="single"
            collapsible
            className="flex w-full flex-col gap-1"
            value={openedTableInSidebar}
            onValueChange={openTableFromSidebar}
            onAnimationEnd={handleScrollToTable}
        >
            <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
            >
                <SortableContext
                    items={groups.flatMap((group) =>
                        group.shown.map((table) => table.id)
                    )}
                    strategy={verticalListSortingStrategy}
                >
                    {groups.map((group, index) => {
                        const visibleCount = group.all.filter(isVisible).length;
                        const checked =
                            visibleCount === group.all.length
                                ? true
                                : visibleCount === 0
                                  ? false
                                  : 'indeterminate';
                        const expanded = !collapsedGroups.has(group.id);
                        const descriptionId = `${descriptionPrefix}-${index}`;
                        return (
                            <div
                                key={group.id}
                                role="group"
                                aria-label={group.name}
                                className="w-full"
                            >
                                <div className="flex items-center gap-2 rounded-md bg-muted/50 px-2">
                                    <Checkbox
                                        aria-label={group.name}
                                        aria-describedby={
                                            checked === 'indeterminate'
                                                ? descriptionId
                                                : undefined
                                        }
                                        checked={checked}
                                        disabled={loading}
                                        onCheckedChange={() =>
                                            setVisibility(
                                                group.shown.map(
                                                    (table) => table.id
                                                ),
                                                !group.shown.every(isVisible)
                                            )
                                        }
                                    />
                                    <button
                                        type="button"
                                        className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left text-sm font-medium"
                                        aria-expanded={expanded}
                                        onClick={() =>
                                            setCollapsedGroups((current) => {
                                                const next = new Set(current);
                                                if (expanded)
                                                    next.add(group.id);
                                                else next.delete(group.id);
                                                return next;
                                            })
                                        }
                                    >
                                        <ChevronDown
                                            className={cn(
                                                'size-4 shrink-0 transition-transform',
                                                !expanded && '-rotate-90'
                                            )}
                                        />
                                        <span className="truncate">
                                            {group.name}
                                        </span>
                                    </button>
                                </div>
                                {checked === 'indeterminate' ? (
                                    <p
                                        id={descriptionId}
                                        className="px-2 py-1 text-xs text-muted-foreground"
                                    >
                                        {t(
                                            'side_panel.tables_section.partial_area_visibility',
                                            {
                                                checked: visibleCount,
                                                total: group.all.length,
                                            }
                                        )}
                                    </p>
                                ) : null}
                                {expanded ? (
                                    <div className="ml-3">
                                        {group.shown.map((table) => (
                                            <TableListItem
                                                key={table.id}
                                                table={table}
                                                ref={refs[table.id]}
                                                visible={isVisible(table)}
                                                visibilityDisabled={loading}
                                                onVisibilityChange={(visible) =>
                                                    setVisibility(
                                                        [table.id],
                                                        visible
                                                    )
                                                }
                                            />
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </SortableContext>
            </DndContext>
        </Accordion>
    );
};
