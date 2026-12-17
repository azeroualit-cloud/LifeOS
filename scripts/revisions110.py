"""Revision stamps for reference reads. No changes to application rows."""
import sqlite3

GROUPS = {
    'food': 'web_food_diary',
    'bloom': 'web_bloom_collections web_bloom_items web_bloom_app',
}

def statements():
    yield "CREATE TABLE IF NOT EXISTS lo_revision110 (area TEXT PRIMARY KEY, rev INTEGER NOT NULL)"
    for group, tables in GROUPS.items():
        yield f"INSERT OR IGNORE INTO lo_revision110(area,rev) VALUES('{group}',1)"
        for table in tables.split():
            for event in ('INSERT','DELETE','UPDATE'):
                yield (f"CREATE TRIGGER IF NOT EXISTS lo110_{table}_{event} AFTER {event} ON {table} "
                       f"BEGIN UPDATE lo_revision110 SET rev=rev+1 WHERE area='{group}'; END;")
if __name__ == '__main__':
    db = sqlite3.connect(':memory:')
    for tables in GROUPS.values():
        for table in tables.split():
            db.execute(f'CREATE TABLE {table}(n INTEGER)')
    db.execute('CREATE TABLE web_settings(key TEXT)')
    for _ in range(2):
        for sql in statements():
            db.execute(sql)
    def stamps():
        return dict(db.execute('SELECT area,rev FROM lo_revision110'))
    for group, tables in GROUPS.items():
        for table in tables.split():
            start = stamps()
            for query in ('INSERT INTO {} VALUES(1)','UPDATE {} SET n=2','DELETE FROM {}'):
                assert db.execute(query.format(table)).rowcount == 1
            start[group] += 3
            assert stamps() == start
    db.commit()
    start = stamps()
    db.execute("INSERT INTO web_food_diary VALUES(1)")
    assert stamps()['food'] == start['food'] + 1
    db.rollback()
    assert stamps() == start
    print('Revision isolation, repeat install and rollback OK')
