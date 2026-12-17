import { defaultSchemas } from '@/lib/data/default-schemas';
import { areFieldTypesCompatible } from '@/lib/data/data-types/data-types';
import type { DBField } from '@/lib/domain/db-field';
import type { DBTable } from '@/lib/domain/db-table';
import { getTableDimensions } from '@/lib/domain/db-table';
import type { Diagram } from '@/lib/domain/diagram';
import { findContainingArea } from '@/lib/utils/area-utils';
import { applyDBMLChanges } from './apply-dbml';

export interface AreaDBMLMappings {
    tables: Record<string, string | null>;
    fields: Record<string, string | null>;
}

const tableKey = (table: DBTable, defaultSchema?: string) =>
    JSON.stringify([table.schema || defaultSchema || '', table.name]);

export const getAreaDBMLDiagram = (
    diagram: Diagram,
    areaId: string
): Diagram => {
    if (!diagram.areas?.some((area) => area.id === areaId)) {
        throw new Error('The selected area no longer exists.');
    }

    const tables = (diagram.tables ?? []).filter(
        (table) => table.parentAreaId === areaId
    );
    if (
        tables.some(
            (table) =>
                table.fields.length === 0 ||
                table.fields.some((field) => !field.name)
        )
    ) {
        throw new Error(
            'Area DBML cannot safely represent empty tables or unnamed fields.'
        );
    }
    const tableKeys = new Set<string>();
    for (const table of tables) {
        const key = tableKey(table, defaultSchemas[diagram.databaseType]);
        if (
            tableKeys.has(key) ||
            new Set(table.fields.map((field) => field.name)).size !==
                table.fields.length
        ) {
            throw new Error(
                'Area DBML cannot safely represent duplicate tables or fields.'
            );
        }
        tableKeys.add(key);
    }
    const tableIds = new Set(tables.map((table) => table.id));
    return {
        ...diagram,
        tables,
        relationships: (diagram.relationships ?? []).filter(
            (relationship) =>
                tableIds.has(relationship.sourceTableId) &&
                tableIds.has(relationship.targetTableId)
        ),
        dependencies: [],
    };
};

export interface AreaDBMLMatch {
    source: DBTable;
    target: DBTable | null | undefined;
    fields: { source: DBField; target: DBField | null | undefined }[];
}

export const matchAreaDBMLObjects = (
    source: Diagram,
    target: Diagram,
    mappings: AreaDBMLMappings
): AreaDBMLMatch[] => {
    const targetTables = target.tables ?? [];
    const usedTables = new Set<string>();
    const usedFields = new Set<string>();
    const defaultSchema = defaultSchemas[source.databaseType];

    for (const table of source.tables ?? []) {
        const choice = mappings.tables[table.id];
        if (choice == null) continue;
        if (!targetTables.some((candidate) => candidate.id === choice)) {
            throw new Error(
                `The replacement for ${table.name} no longer exists.`
            );
        }
        if (usedTables.has(choice)) {
            throw new Error('A replacement table can only be selected once.');
        }
        usedTables.add(choice);
    }

    return (source.tables ?? []).map((table) => {
        const choice = mappings.tables[table.id];
        const matched =
            choice === null
                ? null
                : choice !== undefined
                  ? targetTables.find((candidate) => candidate.id === choice)
                  : targetTables.find(
                        (candidate) =>
                            !usedTables.has(candidate.id) &&
                            tableKey(candidate, defaultSchema) ===
                                tableKey(table, defaultSchema)
                    );
        if (matched && choice === undefined) usedTables.add(matched.id);

        if (matched) {
            for (const field of table.fields) {
                const fieldChoice = mappings.fields[field.id];
                if (fieldChoice == null) continue;
                if (
                    !matched.fields.some(
                        (candidate) => candidate.id === fieldChoice
                    )
                ) {
                    throw new Error(
                        `The replacement for ${table.name}.${field.name} no longer exists.`
                    );
                }
                if (usedFields.has(fieldChoice)) {
                    throw new Error(
                        'A replacement field can only be selected once.'
                    );
                }
                usedFields.add(fieldChoice);
            }
        }

        const fields = table.fields.map((field) => {
            if (!matched) return { source: field, target: matched };
            const fieldChoice = mappings.fields[field.id];
            const targetField =
                fieldChoice === null
                    ? null
                    : fieldChoice !== undefined
                      ? matched.fields.find(
                            (candidate) => candidate.id === fieldChoice
                        )
                      : matched.fields.find(
                            (candidate) =>
                                !usedFields.has(candidate.id) &&
                                candidate.name === field.name
                        );
            if (targetField && fieldChoice === undefined) {
                usedFields.add(targetField.id);
            }
            return { source: field, target: targetField };
        });
        return { source: table, target: matched, fields };
    });
};

export const applyAreaDBMLChanges = ({
    diagram,
    areaId,
    baseline,
    target,
    mappings,
}: {
    diagram: Diagram;
    areaId: string;
    baseline: Diagram;
    target: Diagram;
    mappings: AreaDBMLMappings;
}): Diagram => {
    const source = getAreaDBMLDiagram(diagram, areaId);
    const normalizedTypes = (types: Diagram['customTypes']) =>
        JSON.stringify(
            (types ?? [])
                .map((type) => ({
                    schema: type.schema ?? '',
                    name: type.name,
                    kind: type.kind,
                    values: type.values ?? [],
                    fields: type.fields ?? [],
                }))
                .sort((a, b) =>
                    `${a.schema}.${a.name}`.localeCompare(
                        `${b.schema}.${b.name}`
                    )
                )
        );
    if (
        normalizedTypes(baseline.customTypes) !==
        normalizedTypes(target.customTypes)
    ) {
        throw new Error('Shared custom types cannot be changed in area DBML.');
    }
    const matches = matchAreaDBMLObjects(source, target, mappings);
    if (
        matches.some(
            (match) =>
                match.target === undefined ||
                (match.target &&
                    match.fields.some((field) => field.target === undefined))
        )
    ) {
        throw new Error(
            'Choose a replacement or deletion for each missing object.'
        );
    }

    const areaIds = new Set((source.tables ?? []).map((table) => table.id));
    const outsideTables = (diagram.tables ?? []).filter(
        (table) => !areaIds.has(table.id)
    );
    const defaultSchema = defaultSchemas[diagram.databaseType];
    const keys = new Set(
        outsideTables.map((table) => tableKey(table, defaultSchema))
    );
    for (const table of target.tables ?? []) {
        const key = tableKey(table, defaultSchema);
        if (keys.has(key)) {
            throw new Error(
                `Table "${table.schema ? `${table.schema}.` : ''}${table.name}" conflicts with another table.`
            );
        }
        keys.add(key);
    }

    const renamedSourceTables = matches
        .filter((match) => match.target)
        .map((match) => ({
            ...match.source,
            name: match.target!.name,
            schema: match.target!.schema,
            fields: match.fields
                .filter((field) => field.target)
                .map((field) => ({
                    ...field.source,
                    name: field.target!.name,
                })),
        }));

    const updated = applyDBMLChanges({
        sourceDiagram: { ...source, tables: renamedSourceTables },
        targetDiagram: {
            ...source,
            ...target,
            areas: source.areas,
            notes: source.notes,
        },
    });
    const area = diagram.areas!.find((candidate) => candidate.id === areaId)!;
    const placedTables = (diagram.tables ?? []).filter(
        (table) => !areaIds.has(table.id)
    );
    const updatedTables = (updated.tables ?? []).map((table) => {
        if (areaIds.has(table.id)) return table;
        const { width, height } = getTableDimensions(table);
        if (width > area.width || height > area.height) {
            throw new Error(
                `Enlarge the area before adding table "${table.name}".`
            );
        }
        for (let y = area.y; y + height <= area.y + area.height; y += 20) {
            for (let x = area.x; x + width <= area.x + area.width; x += 20) {
                const candidate = { ...table, parentAreaId: areaId, x, y };
                const overlaps = [
                    ...placedTables,
                    ...(updated.tables ?? []).filter((t) => areaIds.has(t.id)),
                ].some((other) => {
                    const size = getTableDimensions(other);
                    return (
                        x < other.x + size.width &&
                        x + width > other.x &&
                        y < other.y + size.height &&
                        y + height > other.y
                    );
                });
                if (
                    !overlaps &&
                    findContainingArea(candidate, diagram.areas ?? [])?.id ===
                        areaId
                ) {
                    placedTables.push(candidate);
                    return candidate;
                }
            }
        }
        throw new Error(
            `Not enough space in the area for table "${table.name}".`
        );
    });
    for (const table of updatedTables) {
        if (findContainingArea(table, diagram.areas ?? [])?.id !== areaId) {
            throw new Error(
                `Table "${table.name}" would no longer fit in the selected area.`
            );
        }
    }
    const updatedById = new Map(
        updatedTables.map((table) => [table.id, table])
    );

    const outsideRelationships = (diagram.relationships ?? []).filter(
        (relationship) =>
            !areaIds.has(relationship.sourceTableId) ||
            !areaIds.has(relationship.targetTableId)
    );
    for (const relationship of outsideRelationships) {
        if (
            !areaIds.has(relationship.sourceTableId) &&
            !areaIds.has(relationship.targetTableId)
        ) {
            continue;
        }
        const sourceTable =
            updatedById.get(relationship.sourceTableId) ??
            outsideTables.find(
                (table) => table.id === relationship.sourceTableId
            );
        const targetTable =
            updatedById.get(relationship.targetTableId) ??
            outsideTables.find(
                (table) => table.id === relationship.targetTableId
            );
        const sourceField = sourceTable?.fields.find(
            (field) => field.id === relationship.sourceFieldId
        );
        const targetField = targetTable?.fields.find(
            (field) => field.id === relationship.targetFieldId
        );
        const oldSourceField = (diagram.tables ?? [])
            .find((table) => table.id === relationship.sourceTableId)
            ?.fields.find((field) => field.id === relationship.sourceFieldId);
        const oldTargetField = (diagram.tables ?? [])
            .find((table) => table.id === relationship.targetTableId)
            ?.fields.find((field) => field.id === relationship.targetFieldId);
        const typeChanged =
            sourceField?.type.id !== oldSourceField?.type.id ||
            targetField?.type.id !== oldTargetField?.type.id ||
            !!sourceField?.isArray !== !!oldSourceField?.isArray ||
            !!targetField?.isArray !== !!oldTargetField?.isArray;
        const compatible =
            sourceField &&
            targetField &&
            !!sourceField.isArray === !!targetField.isArray &&
            areFieldTypesCompatible(
                sourceField.type,
                targetField.type,
                diagram.databaseType
            );
        if (!sourceField || !targetField || (typeChanged && !compatible)) {
            throw new Error(
                `Resolve the cross-area relationship "${relationship.name}" before applying this change.`
            );
        }
    }

    for (const dependency of diagram.dependencies ?? []) {
        if (
            (areaIds.has(dependency.tableId) &&
                !updatedById.has(dependency.tableId)) ||
            (areaIds.has(dependency.dependentTableId) &&
                !updatedById.has(dependency.dependentTableId))
        ) {
            throw new Error('Resolve dependencies before deleting a table.');
        }
    }

    const changedSchema = (tableId: string): string | null | undefined => {
        const oldTable = source.tables?.find((table) => table.id === tableId);
        const newTable = updatedById.get(tableId);
        if (
            !oldTable ||
            !newTable ||
            (oldTable.schema || defaultSchema) ===
                (newTable.schema || defaultSchema)
        ) {
            return undefined;
        }
        return newTable.schema || defaultSchema || null;
    };
    const preservedRelationships = outsideRelationships.map((relationship) => ({
        ...relationship,
        ...(relationship.sourceSchema != null &&
        changedSchema(relationship.sourceTableId) !== undefined
            ? {
                  sourceSchema: changedSchema(relationship.sourceTableId),
              }
            : {}),
        ...(relationship.targetSchema != null &&
        changedSchema(relationship.targetTableId) !== undefined
            ? {
                  targetSchema: changedSchema(relationship.targetTableId),
              }
            : {}),
    }));
    const dependencies = diagram.dependencies?.map((dependency) => ({
        ...dependency,
        ...(dependency.schema != null &&
        changedSchema(dependency.tableId) !== undefined
            ? { schema: changedSchema(dependency.tableId) }
            : {}),
        ...(dependency.dependentSchema != null &&
        changedSchema(dependency.dependentTableId) !== undefined
            ? { dependentSchema: changedSchema(dependency.dependentTableId) }
            : {}),
    }));
    const updatedRelationships = new Map(
        [...preservedRelationships, ...(updated.relationships ?? [])].map(
            (relationship) => [relationship.id, relationship]
        )
    );
    const originalRelationshipIds = new Set(
        (diagram.relationships ?? []).map((relationship) => relationship.id)
    );
    const originalTableIds = new Set(
        (diagram.tables ?? []).map((table) => table.id)
    );
    return {
        ...diagram,
        tables: [
            ...(diagram.tables ?? []).flatMap((table) => {
                if (!areaIds.has(table.id)) return [table];
                const replacement = updatedById.get(table.id);
                return replacement ? [replacement] : [];
            }),
            ...updatedTables.filter((table) => !originalTableIds.has(table.id)),
        ],
        relationships: [
            ...(diagram.relationships ?? []).flatMap((relationship) => {
                const replacement = updatedRelationships.get(relationship.id);
                return replacement ? [replacement] : [];
            }),
            ...[...updatedRelationships.values()].filter(
                (relationship) => !originalRelationshipIds.has(relationship.id)
            ),
        ],
        dependencies,
    };
};
