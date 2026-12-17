import { describe, expect, it } from 'vitest';
import { DatabaseType } from '@/lib/domain/database-type';
import { filterMetadataByTables } from '../filter-metadata';
import { loadFromDatabaseMetadata } from '../import';
import {
    DatabaseMetadataSchema,
    type DatabaseMetadata,
} from '../metadata-types/database-metadata';
import { fixMetadataJson } from '../utils';
import { generateDBFieldSuffix } from '@/lib/domain/db-field';
import { importDBMLToDiagram } from '@/lib/dbml/dbml-import/dbml-import';
import { generateDBMLFromDiagram } from '@/lib/dbml/dbml-export/dbml-export';
import { exportBaseSQL } from '@/lib/data/sql-export/export-sql-script';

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
            fields: [
                {
                    type: { id: 'decimal', name: 'decimal' },
                    precision: 12,
                    scale: 2,
                },
            ],
        });
    });

    it('preserves zero scale and nested complex types through metadata import', async () => {
        const diagram = await loadFromDatabaseMetadata({
            databaseType: DatabaseType.DATABRICKS,
            databaseMetadata: {
                ...metadata,
                columns: [
                    ...metadata.columns,
                    {
                        schema: 'reporting',
                        table: 'daily',
                        name: 'whole',
                        type: 'DECIMAL(38,0)',
                        ordinal_position: 1,
                        nullable: true,
                        precision: { precision: 38, scale: 0 },
                    },
                    {
                        schema: 'reporting',
                        table: 'daily',
                        name: 'nested',
                        type: 'STRUCT<amount:DECIMAL(12,2)>',
                        ordinal_position: 2,
                        nullable: true,
                    },
                    {
                        schema: 'reporting',
                        table: 'daily',
                        name: 'default_decimal',
                        type: 'DECIMAL',
                        ordinal_position: 3,
                        nullable: true,
                    },
                    {
                        schema: 'reporting',
                        table: 'daily',
                        name: 'precision_only',
                        type: 'NUMERIC(7)',
                        ordinal_position: 4,
                        nullable: true,
                    },
                ],
            },
        });
        const fields = diagram.tables?.find(
            (table) => table.name === 'daily'
        )?.fields;
        const whole = fields?.find((field) => field.name === 'whole');
        expect(whole).toMatchObject({
            type: { id: 'decimal', name: 'decimal' },
            precision: 38,
            scale: 0,
        });
        expect(generateDBFieldSuffix(whole!)).toBe('(38, 0)');
        expect(
            fields?.find((field) => field.name === 'nested')?.type.name
        ).toBe('struct<amount:decimal(12,2)>');
        expect(
            fields?.find((field) => field.name === 'default_decimal')
        ).toMatchObject({ precision: 10, scale: 0 });
        expect(
            fields?.find((field) => field.name === 'precision_only')
        ).toMatchObject({
            type: { id: 'decimal', name: 'decimal' },
            precision: 7,
            scale: 0,
        });
    });

    it('round-trips decimal precision and zero scale through DBML', async () => {
        const diagram = await importDBMLToDiagram(
            'Table amounts {\n  total decimal(12,0)\n}',
            { databaseType: DatabaseType.DATABRICKS }
        );
        expect(diagram.tables?.[0].fields[0]).toMatchObject({
            type: { id: 'decimal', name: 'decimal' },
            precision: 12,
            scale: 0,
        });
        expect(
            exportBaseSQL({
                diagram,
                targetDatabaseType: DatabaseType.DATABRICKS,
            })
        ).toContain('decimal(12, 0)');
        const exported = generateDBMLFromDiagram(diagram);
        expect(exported.error).toBeFalsy();
        const reimported = await importDBMLToDiagram(exported.inlineDbml, {
            databaseType: DatabaseType.DATABRICKS,
        });
        expect(reimported.tables?.[0].fields[0]).toMatchObject({
            precision: 12,
            scale: 0,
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
