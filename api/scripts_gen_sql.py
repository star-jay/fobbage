"""Generate supabase/migrations/0001_init.sql from the SQLAlchemy models.

    uv run python scripts_gen_sql.py > ../supabase/migrations/0001_init.sql
"""

from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable

from app.models import Base

print("-- Generated from api/app/models.py by scripts_gen_sql.py. Do not edit by hand.\n")
for table in Base.metadata.sorted_tables:
    print(str(CreateTable(table).compile(dialect=postgresql.dialect())).strip() + ";\n")
    for index in sorted(table.indexes, key=lambda i: i.name or ""):
        print(str(CreateIndex(index).compile(dialect=postgresql.dialect())).strip() + ";")
    print()
print("-- The browser never talks to Postgres directly; only the API does.")
print("-- RLS on with no policies denies the anon/authenticated roles everything.")
for table in Base.metadata.sorted_tables:
    print(f"ALTER TABLE public.{table.name} ENABLE ROW LEVEL SECURITY;")
