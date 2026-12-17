import type { DataTypeData } from './data-types';

export const databricksDataTypes: readonly DataTypeData[] = [
    { name: 'bigint', id: 'bigint' },
    { name: 'binary', id: 'binary' },
    { name: 'boolean', id: 'boolean' },
    { name: 'date', id: 'date' },
    { name: 'decimal', id: 'decimal' },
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
