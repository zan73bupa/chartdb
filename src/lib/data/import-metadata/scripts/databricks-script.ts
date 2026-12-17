export const databricksQuery = `WITH
relations AS (
    SELECT table_catalog, table_schema, table_name, table_type, comment
    FROM information_schema.tables
    WHERE table_catalog = current_catalog()
      AND table_schema <> 'information_schema'
),
table_metadata AS (
    SELECT collect_list(named_struct(
        'schema', table_schema,
        'table', table_name,
        'type', table_type,
        'comment', coalesce(comment, '')
    )) AS items
    FROM relations
),
column_metadata AS (
    SELECT collect_list(named_struct(
        'schema', c.table_schema,
        'table', c.table_name,
        'name', c.column_name,
        'type', c.full_data_type,
        'ordinal_position', c.ordinal_position,
        'nullable', c.is_nullable = 'YES',
        'default', c.column_default,
        'comment', c.comment
    )) AS items
    FROM information_schema.columns c
    JOIN relations t ON c.table_catalog = t.table_catalog
        AND c.table_schema = t.table_schema AND c.table_name = t.table_name
),
primary_keys AS (
    SELECT collect_list(named_struct(
        'schema', k.table_schema,
        'table', k.table_name,
        'column', k.column_name,
        'pk_def', tc.constraint_name
    )) AS items
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage k
        ON tc.constraint_catalog = k.constraint_catalog
        AND tc.constraint_schema = k.constraint_schema
        AND tc.constraint_name = k.constraint_name
    JOIN relations t ON k.table_catalog = t.table_catalog
        AND k.table_schema = t.table_schema AND k.table_name = t.table_name
    WHERE tc.constraint_type = 'PRIMARY KEY'
),
foreign_keys AS (
    SELECT collect_list(named_struct(
        'schema', fk.table_schema,
        'table', fk.table_name,
        'column', fk.column_name,
        'foreign_key_name', fk.constraint_name,
        'reference_schema', pk.table_schema,
        'reference_table', pk.table_name,
        'reference_column', pk.column_name,
        'fk_def', fk.constraint_name
    )) AS items
    FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage fk
        ON rc.constraint_catalog = fk.constraint_catalog
        AND rc.constraint_schema = fk.constraint_schema
        AND rc.constraint_name = fk.constraint_name
    JOIN information_schema.key_column_usage pk
        ON rc.unique_constraint_catalog = pk.constraint_catalog
        AND rc.unique_constraint_schema = pk.constraint_schema
        AND rc.unique_constraint_name = pk.constraint_name
        AND fk.position_in_unique_constraint = pk.ordinal_position
    JOIN relations source ON fk.table_catalog = source.table_catalog
        AND fk.table_schema = source.table_schema AND fk.table_name = source.table_name
    JOIN relations target ON pk.table_catalog = target.table_catalog
        AND pk.table_schema = target.table_schema AND pk.table_name = target.table_name
),
view_metadata AS (
    SELECT collect_list(named_struct(
        'schema', t.table_schema,
        'view_name', t.table_name,
        'view_definition', base64(encode(coalesce(v.view_definition, ''), 'UTF-8'))
    )) AS items
    FROM relations t
    LEFT JOIN information_schema.views v ON t.table_catalog = v.table_catalog
        AND t.table_schema = v.table_schema AND t.table_name = v.table_name
    WHERE t.table_type IN ('VIEW', 'MATERIALIZED_VIEW')
)
SELECT to_json(named_struct(
    'fk_info', fk.items,
    'pk_info', pk.items,
    'columns', col.items,
    'indexes', array(),
    'tables', tbl.items,
    'views', vw.items,
    'database_name', current_catalog(),
    'version', ''
), map('ignoreNullFields', 'false')) AS metadata_json_to_import
FROM table_metadata tbl
CROSS JOIN column_metadata col
CROSS JOIN primary_keys pk
CROSS JOIN foreign_keys fk
CROSS JOIN view_metadata vw;`;
