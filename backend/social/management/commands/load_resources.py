"""Load the Growth accelerator resources from social/resources.json.

    python manage.py load_resources            # add new ones, update changed ones
    python manage.py load_resources --dry-run  # only show what would change

Entries are matched by their link (url), so running it again never creates
duplicates. Resources added or edited in the admin panel that are not in the
file are left alone.
"""
import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from social.models import Resource

FILE = Path(__file__).resolve().parents[2] / "resources.json"
FIELDS = ["domain", "kind", "title", "provider", "description", "is_free", "city", "address", "order"]


class Command(BaseCommand):
    help = "Add or update Growth accelerator resources from social/resources.json"

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Show what would change without saving")

    def handle(self, *args, dry_run=False, **options):
        items = json.loads(FILE.read_text(encoding="utf-8"))
        created = updated = unchanged = 0
        with transaction.atomic():
            for item in items:
                obj = Resource.objects.filter(url=item["url"]).first()
                if obj is None:
                    obj = Resource(url=item["url"], **{f: item[f] for f in FIELDS})
                    obj.full_clean()
                    if not dry_run:
                        obj.save()
                    created += 1
                    self.stdout.write(f"  + {item['domain']:8} {item['title']}")
                    continue
                changes = {f: item[f] for f in FIELDS if getattr(obj, f) != item[f]}
                if not changes:
                    unchanged += 1
                    continue
                for f, v in changes.items():
                    setattr(obj, f, v)
                obj.full_clean()
                if not dry_run:
                    obj.save()
                updated += 1
                self.stdout.write(f"  ~ {item['domain']:8} {item['title']} ({', '.join(changes)})")
            if dry_run:
                transaction.set_rollback(True)
        verb = "Would add" if dry_run else "Added"
        self.stdout.write(self.style.SUCCESS(
            f"{verb} {created}, {'would update' if dry_run else 'updated'} {updated}, unchanged {unchanged} "
            f"(from {FILE.name}, {len(items)} entries)"))
