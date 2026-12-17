import { describe, expect, it } from 'vitest';
import { DatabaseType } from '@/lib/domain/database-type';
import { filterMetadataByTables } from '../filter-metadata';
import { loadFromDatabaseMetadata } from '../import';
import {
    DatabaseMetadataSchema,
    type DatabaseMetadata,
} from '../metadata-types/database-metadata';
import { fixMetadataJson } from '../utils';

const metadata: DatabaseMetadata = {
    database_name: 'main',
    version: '',
    tables: [
        { schema: 'sales', table: 'customers', type: 'MANAGED' },
        { schema: 'sales', table: 'orders', type: 'EXTERNAL' },
        { schema: 'reporting', table: 'orders_view', type: 'VIEW' },
        { schema: 'reporting', table: 'daily', type: 'MATERIALIZED_VIEW' },
    ],
    columns: [
        {
            schema: 'sales',
            table: 'customers',
            name: 'id',
            type: 'BIGINT',
            ordinal_position: 0,
            nullable: false,
        },
        {
            schema: 'sales',
            table: 'customers',
            name: 'region',
            type: 'STRING',
            ordinal_position: 1,
            nullable: false,
        },
        {
            schema: 'sales',
            table: 'orders',
            name: 'customer_id',
            type: 'BIGINT',
            ordinal_position: 0,
            nullable: true,
        },
        {
            schema: 'sales',
            table: 'orders',
            name: 'region',
            type: 'STRING',
            ordinal_position: 1,
            nullable: true,
        },
        {
            schema: 'reporting',
            table: 'orders_view',
            name: 'details',
            type: 'ARRAY<STRING>',
            ordinal_position: 0,
            nullable: true,
            comment: 'Quoted "comment"',
        },
        {
            schema: 'reporting',
            table: 'daily',
            name: 'total',
            type: 'DECIMAL(12,2)',
            ordinal_position: 0,
            nullable: true,
        },
    ],
    pk_info: [
        {
            schema: 'sales',
            table: 'customers',
            column: 'id',
            pk_def: 'pk_customer',
        },
        {
            schema: 'sales',
            table: 'customers',
            column: 'region',
            pk_def: 'pk_customer',
        },
    ],
    fk_info: [
        {
            schema: 'sales',
            table: 'orders',
            column: 'customer_id',
            foreign_key_name: 'fk_customer',
            reference_schema: 'sales',
            reference_table: 'customers',
            reference_column: 'id',
            fk_def: 'fk_customer',
        },
        {
            schema: 'sales',
            table: 'orders',
            column: 'region',
            foreign_key_name: 'fk_customer',
            reference_schema: 'sales',
            reference_table: 'customers',
            reference_column: 'region',
            fk_def: 'fk_customer',
        },
    ],
    indexes: [],
    views: [
        { schema: 'reporting', view_name: 'orders_view', view_definition: '' },
        { schema: 'reporting', view_name: 'daily', view_definition: '' },
    ],
};

describe('Databricks metadata import', () => {
    it('imports columns, composite keys, and views from a metadata result', async () => {
        const parsed = DatabaseMetadataSchema.parse(
            JSON.parse(fixMetadataJson(JSON.stringify(metadata)))
        );
        const diagram = await loadFromDatabaseMetadata({
            databaseType: DatabaseType.DATABRICKS,
            databaseMetadata: parsed,
        });
        if (!diagram.tables) throw new Error('Expected imported tables');

        const customers = diagram.tables.find(
            (table) => table.name === 'customers'
        )!;
        expect(
            customers.fields
                .filter((field) => field.primaryKey)
                .map((field) => field.name)
        ).toEqual(['id', 'region']);
        expect(diagram.relationships).toHaveLength(2);
        const view = diagram.tables.find(
            (table) => table.name === 'orders_view'
        )!;
        expect(view.isView).toBe(true);
        expect(view.fields[0]).toMatchObject({
            name: 'details',
            type: { name: 'array<string>' },
            comments: 'Quoted "comment"',
        });
        expect(
            diagram.tables.find((table) => table.name === 'daily')
        ).toMatchObject({
            isView: true,
            isMaterializedView: true,
        });
    });

    it('retains selected views and their columns when filtering metadata', async () => {
        const filtered = filterMetadataByTables({
            metadata,
            selectedTables: [
                { schema: 'reporting', table: 'orders_view', type: 'view' },
                { schema: 'reporting', table: 'daily', type: 'view' },
            ],
        });
        const diagram = await loadFromDatabaseMetadata({
            databaseType: DatabaseType.DATABRICKS,
            databaseMetadata: filtered,
        });
        if (!diagram.tables) throw new Error('Expected imported tables');
        expect(diagram.tables.map((table) => table.name)).toEqual([
            'daily',
            'orders_view',
        ]);
        expect(diagram.tables.map((table) => table.fields.length)).toEqual([
            1, 1,
        ]);
        expect(diagram.relationships).toEqual([]);
    });

    it('accepts an empty catalog', async () => {
        const empty = {
            ...metadata,
            tables: [],
            columns: [],
            pk_info: [],
            fk_info: [],
            views: [],
        };
        expect(DatabaseMetadataSchema.safeParse(empty).success).toBe(true);
        const diagram = await loadFromDatabaseMetadata({
            databaseType: DatabaseType.DATABRICKS,
            databaseMetadata: empty,
        });
        expect(diagram.tables).toEqual([]);
    });
});
