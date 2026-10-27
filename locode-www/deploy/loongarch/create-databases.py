"""Create only new, separate Vastbase lab roles/databases. Run as root locally."""
import getpass
import os
import subprocess


def sql(database, statement):
    command = ['runuser', '-u', 'vastbase', '--', 'bash', '-c',
               'source /home/vastbase/.Vastbase; exec vsql -X -v ON_ERROR_STOP=1 -At -d "$1"', 'bash', database]
    result = subprocess.run(command, input=statement, text=True, capture_output=True, check=False)
    if result.returncode:
        # Do not echo statements or errors that might contain a password literal.
        raise SystemExit('Database operation failed; preserve the partial state and inspect locally as administrator.')
    return result.stdout.strip()


def main():
    if os.geteuid() != 0:
        raise SystemExit('Run locally as root.')
    if sql('postgres', "SELECT datcompatibility FROM pg_database WHERE datname='template1';") != 'PG':
        raise SystemExit('PG template1 required.')
    count = sql('postgres', "SELECT (SELECT count(*) FROM pg_database WHERE datname IN ('locode_platform','locode_business'))"
                "+(SELECT count(*) FROM pg_roles WHERE rolname IN ('locode_app','locode_biz')); ")
    if count != '0':
        raise SystemExit('Existing target database or role: refused without changing anything.')
    passwords = [getpass.getpass('New platform DB password: '), getpass.getpass('New business DB password: ')]
    if any(len(value) < 16 or any(c in value for c in '\r\n\x00') for value in passwords) or passwords[0] == passwords[1]:
        raise SystemExit('Use two different passwords of at least 16 characters without control characters.')
    for database, role, password in zip(['locode_platform', 'locode_business'], ['locode_app', 'locode_biz'], passwords):
        literal = password.replace("'", "''")
        sql('postgres', f"CREATE USER {role} WITH PASSWORD '{literal}';")
        sql('postgres', f"CREATE DATABASE {database} OWNER {role} ENCODING 'UTF8';")
        sql(database, f"GRANT USAGE, CREATE ON SCHEMA public TO {role};")
    print('Created two separate empty databases and roles. Store credentials privately; no password file was written.')


if __name__ == '__main__':
    main()
