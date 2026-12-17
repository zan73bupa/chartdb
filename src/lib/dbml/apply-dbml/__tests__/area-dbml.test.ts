import { describe, expect, it } from 'vitest';
import { DatabaseType } from '@/lib/domain/database-type';
import { DBCustomTypeKind } from '@/lib/domain/db-custom-type';
import type { DBField } from '@/lib/domain/db-field';
import type { DBTable } from '@/lib/domain/db-table';
import type { Diagram } from '@/lib/domain/diagram';
import {
    applyAreaDBMLChanges,
    getAreaDBMLDiagram,
    matchAreaDBMLObjects,
} from '../area-dbml';

const field = (id: string, name: string): DBField => ({
    id,
    name,
    type: { id: 'integer', name: 'integer' },
    primaryKey: true,
    unique: true,
    nullable: false,
    createdAt: 1,
});

const table = (
    id: string,
    name: string,
    parentAreaId: string | null,
    x: number
): DBTable => ({
    id,
    name,
    schema: 'public',
    parentAreaId,
    x,
    y: 20,
    color: '#ffffff',
    createdAt: 1,
    isView: false,
    fields: [field(`${id}-field`, 'id')],
    indexes: [],
});

const diagram = (): Diagram => ({
    id: 'diagram',
    name: 'diagram',
    databaseType: DatabaseType.POSTGRESQL,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    areas: [
        {
            id: 'area',
            name: 'Area',
            x: 0,
            y: 0,
            width: 800,
            height: 600,
            color: '#ffffff',
        },
    ],
    notes: [
        {
            id: 'note',
            content: 'Keep',
            x: 0,
            y: 0,
            width: 200,
            height: 150,
            color: '#ffffff',
        },
    ],
    tables: [
        table('inside', 'inside', 'area', 20),
        table('outside', 'outside', null, 1000),
    ],
    relationships: [
        {
            id: 'cross',
            name: 'cross',
            sourceTableId: 'inside',
            sourceFieldId: 'inside-field',
            targetTableId: 'outside',
            targetFieldId: 'outside-field',
            sourceCardinality: 'many',
            targetCardinality: 'one',
            createdAt: 1,
        },
    ],
    customTypes: [],
    dependencies: [],
});

describe('area DBML merge', () => {
    it('preserves IDs and cross-area relationships when a table and field are mapped to new names', () => {
        const source = diagram();
        const baseline = getAreaDBMLDiagram(source, 'area');
        const renamed = table('parsed-table', 'renamed', null, 0);
        renamed.fields[0] = field('parsed-field', 'renamed_id');
        const target = { ...baseline, tables: [renamed] };
        const mappings = {
            tables: { inside: renamed.id },
            fields: { 'inside-field': renamed.fields[0].id },
        };

        const result = applyAreaDBMLChanges({
            diagram: source,
            areaId: 'area',
            baseline,
            target,
            mappings,
        });

        expect(
            result.tables?.find((item) => item.id === 'inside')
        ).toMatchObject({
            name: 'renamed',
            x: 20,
            parentAreaId: 'area',
            fields: [{ id: 'inside-field', name: 'renamed_id' }],
        });
        expect(result.tables?.find((item) => item.id === 'outside')).toEqual(
            source.tables?.[1]
        );
        expect(result.tables?.map((item) => item.id)).toEqual([
            'inside',
            'outside',
        ]);
        expect(result.relationships).toEqual(source.relationships);
        expect(result.notes).toEqual(source.notes);
    });

    it('requires an explicit choice for missing objects and blocks deleting cross-area endpoints', () => {
        const source = diagram();
        const baseline = getAreaDBMLDiagram(source, 'area');
        const target = { ...baseline, tables: [] };
        const unresolved = { tables: {}, fields: {} };

        expect(
            matchAreaDBMLObjects(baseline, target, unresolved)[0].target
        ).toBeUndefined();
        expect(() =>
            applyAreaDBMLChanges({
                diagram: source,
                areaId: 'area',
                baseline,
                target,
                mappings: unresolved,
            })
        ).toThrow('Choose a replacement or deletion');
        expect(() =>
            applyAreaDBMLChanges({
                diagram: source,
                areaId: 'area',
                baseline,
                target,
                mappings: { tables: { inside: null }, fields: {} },
            })
        ).toThrow('cross-area relationship');
    });

    it('reserves explicit mappings before automatic name matches', () => {
        const source = diagram();
        source.tables!.push(table('second', 'second', 'area', 300));
        const baseline = getAreaDBMLDiagram(source, 'area');
        const target = {
            ...baseline,
            tables: [
                table('parsed-inside', 'inside', null, 0),
                table('parsed-second', 'second', null, 0),
            ],
        };
        const mappings = {
            tables: { inside: 'parsed-second' },
            fields: {},
        };
        const matches = matchAreaDBMLObjects(baseline, target, mappings);
        expect(matches[0].target?.id).toBe('parsed-second');
        expect(matches[1].target).toBeUndefined();

        const result = applyAreaDBMLChanges({
            diagram: source,
            areaId: 'area',
            baseline,
            target,
            mappings: {
                tables: { inside: 'parsed-second', second: 'parsed-inside' },
                fields: {},
            },
        });
        expect(result.tables?.find((item) => item.id === 'inside')?.name).toBe(
            'second'
        );
        expect(result.tables?.find((item) => item.id === 'second')?.name).toBe(
            'inside'
        );
    });

    it('places a newly added table inside the selected area without changing other tables', () => {
        const source = diagram();
        const baseline = getAreaDBMLDiagram(source, 'area');
        const newTable = table('new', 'new_table', null, 0);
        const target = { ...baseline, tables: [...baseline.tables!, newTable] };

        const result = applyAreaDBMLChanges({
            diagram: source,
            areaId: 'area',
            baseline,
            target,
            mappings: { tables: {}, fields: {} },
        });

        expect(result.tables?.find((item) => item.id === 'new')).toMatchObject({
            parentAreaId: 'area',
        });
        expect(result.tables?.find((item) => item.id === 'outside')).toEqual(
            source.tables?.[1]
        );
    });

    it('blocks incompatible changes to a cross-area relationship field', () => {
        const source = diagram();
        const baseline = getAreaDBMLDiagram(source, 'area');
        const changedTable = table('parsed', 'inside', null, 0);
        changedTable.fields[0].type = { id: 'text', name: 'text' };

        expect(() =>
            applyAreaDBMLChanges({
                diagram: source,
                areaId: 'area',
                baseline,
                target: { ...baseline, tables: [changedTable] },
                mappings: { tables: {}, fields: {} },
            })
        ).toThrow('cross-area relationship');

        changedTable.fields[0].type = { id: 'integer', name: 'integer' };
        changedTable.fields[0].isArray = true;
        expect(() =>
            applyAreaDBMLChanges({
                diagram: source,
                areaId: 'area',
                baseline,
                target: { ...baseline, tables: [changedTable] },
                mappings: { tables: {}, fields: {} },
            })
        ).toThrow('cross-area relationship');
    });

    it('updates schema metadata on preserved cross-area relationships and dependencies', () => {
        const source = diagram();
        source.relationships![0].sourceSchema = 'public';
        source.dependencies = [
            {
                id: 'dependency',
                tableId: 'inside',
                dependentTableId: 'outside',
                schema: 'public',
                dependentSchema: 'public',
                createdAt: 1,
            },
        ];
        const baseline = getAreaDBMLDiagram(source, 'area');
        const moved = {
            ...table('parsed', 'inside', null, 0),
            schema: 'other',
        };
        const result = applyAreaDBMLChanges({
            diagram: source,
            areaId: 'area',
            baseline,
            target: { ...baseline, tables: [moved] },
            mappings: { tables: { inside: 'parsed' }, fields: {} },
        });

        expect(result.relationships?.[0].sourceSchema).toBe('other');
        expect(result.dependencies?.[0]).toMatchObject({
            schema: 'other',
            dependentSchema: 'public',
        });
    });

    it('rejects shared type changes and table names used outside the area', () => {
        const source = diagram();
        const baseline = getAreaDBMLDiagram(source, 'area');
        const mappings = { tables: {}, fields: {} };
        const conflicting = {
            ...baseline,
            tables: [...baseline.tables!, table('new', 'outside', null, 0)],
        };
        expect(() =>
            applyAreaDBMLChanges({
                diagram: source,
                areaId: 'area',
                baseline,
                target: conflicting,
                mappings,
            })
        ).toThrow('conflicts with another table');

        const changedTypes = {
            ...baseline,
            customTypes: [
                {
                    id: 'new-type',
                    name: 'status',
                    kind: DBCustomTypeKind.enum,
                    values: ['active'],
                },
            ],
        };
        expect(() =>
            applyAreaDBMLChanges({
                diagram: source,
                areaId: 'area',
                baseline,
                target: changedTypes,
                mappings,
            })
        ).toThrow('Shared custom types');
    });
});
