import type { DataTypeData } from './data-types';
import type { DBField } from '@/lib/domain/db-field';
import type { DBTable } from '@/lib/domain/db-table';

export const databricksDataTypes: readonly DataTypeData[] = [
    { name: 'bigint', id: 'bigint' },
    { name: 'binary', id: 'binary' },
    { name: 'boolean', id: 'boolean' },
    { name: 'date', id: 'date' },
    {
        name: 'decimal',
        id: 'decimal',
        fieldAttributes: {
            precision: { min: 1, max: 38, default: 10 },
            scale: { min: 0, max: 38, default: 0 },
        },
    },
    { name: 'double', id: 'double' },
    { name: 'float', id: 'float' },
    { name: 'int', id: 'int' },
    { name: 'smallint', id: 'smallint' },
    { name: 'string', id: 'string' },
    { name: 'timestamp', id: 'timestamp' },
    { name: 'timestamp_ntz', id: 'timestamp_ntz' },
    { name: 'tinyint', id: 'tinyint' },
    { name: 'variant', id: 'variant' },
];

export const normalizeDatabricksDecimal = (field: DBField): DBField => {
    const match =
        /^(?:decimal|numeric|dec)\s*(?:\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\))?$/i.exec(
            field.type.name
        );
    if (!match) return field;

    return {
        ...field,
        type: { id: 'decimal', name: 'decimal' },
        precision: field.precision ?? (match[1] ? Number(match[1]) : 10),
        scale: field.scale ?? (match[2] ? Number(match[2]) : 0),
    };
};

export const normalizeDatabricksTable = (table: DBTable): DBTable => ({
    ...table,
    fields: table.fields.map(normalizeDatabricksDecimal),
});

export const isValidDatabricksDecimal = (
    precision?: number | null,
    scale?: number | null
): boolean =>
    (precision == null ||
        (Number.isInteger(precision) && precision >= 1 && precision <= 38)) &&
    (scale == null ||
        (precision != null &&
            Number.isInteger(scale) &&
            scale >= 0 &&
            scale <= precision));
