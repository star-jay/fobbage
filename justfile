# use PowerShell instead of sh:
set shell := ["powershell.exe", "-c"]

set dotenv-load := true

username:=env('DJANGO_SUPERUSER_USERNAME')
email:=env('DJANGO_SUPERUSER_EMAIL')
password:=env('DJANGO_SUPERUSER_PASSWORD')

venv:
    backend/.venv/Scripts/activate

manage *ARGS: 
    python backend/manage.py {{ARGS}}

test:
    pytest

serve: 
    python backend/manage.py runserver

createsuperuser:
    python backend/manage.py createsuperuser --noinput

migrate:
    python backend/manage.py migrate