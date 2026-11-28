"""CLI for idempotent initial administrator provisioning.

Usage:
    python -m app.auth_cli bootstrap-admin
    python -m app.auth_cli create-admin --username admin --email admin@aquatrace.local
"""

import argparse
import getpass
import sys

from app.config import get_settings
from app.core.errors import AppError
from app.db.database import db
from app.services.auth import auth_service


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="AquaTrace authentication CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser(
        "bootstrap-admin",
        help="Idempotently provision the initial admin from APP_BOOTSTRAP_ADMIN_* env vars.",
    )

    create_p = sub.add_parser("create-admin", help="Interactively create an initial admin user.")
    create_p.add_argument("--username", required=True, help="Admin username")
    create_p.add_argument("--email", required=True, help="Admin email address")

    args = parser.parse_args(argv)
    db.init()

    try:
        with db.session() as session:
            if args.command == "bootstrap-admin":
                created = auth_service.bootstrap_admin(session, get_settings())
                if created is None:
                    print("No admin created (not configured or an admin already exists).")
                else:
                    print(f"Created initial admin user '{created.username}' ({created.id}).")
            elif args.command == "create-admin":
                password = getpass.getpass("Admin password (min 8 chars): ")
                confirm = getpass.getpass("Confirm password: ")
                if password != confirm:
                    print("Error: passwords do not match.", file=sys.stderr)
                    return 1
                created = auth_service.create_user(
                    session,
                    username=args.username,
                    email=args.email,
                    password=password,
                    role="admin",
                    is_active=True,
                )
                print(f"Created admin user '{created.username}' ({created.id}).")
    except AppError as exc:
        print(f"Error ({exc.code}): {exc.message}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
