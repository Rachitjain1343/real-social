"""
python manage.py seed_demo

Fills the database with the demo people and posts from the prototype, so the
app has something to show. Every demo account uses the password "growing123"
unless you pass --password. Safe to run twice: existing demo users are skipped.
Remove the demo data with: python manage.py seed_demo --delete
"""
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import Follow, User
from social.models import Post, Question, Reaction

USERS = [
    ("ananya.grows", "Ananya Rao", "Second-year CSE. Getting stronger, sharper and closer to my people, one week at a time."),
    ("aarav.runs", "Aarav Mehta", "Engineering student. Training for my first half marathon."),
    ("kabir.s", "Kabir Singh", "Trying to be a better son and brother, one Sunday at a time."),
    ("priya.learns", "Priya Nair", "Maths minor. Explaining things to empty chairs."),
    ("sana.sleeps", "Sana Khan", "Fixing my sleep, then everything else."),
    ("rohan.das", "Rohan Das", "Learning to say sorry first."),
    ("meera.builds", "Meera Joshi", "Building small web apps for my hostel."),
    ("ishaan.v", "Ishaan Verma", "Bodyweight training, zero equipment."),
    ("diya.reads", "Diya Patel", "Reading 30 books this year. Currently on 22."),
    ("arjun.lifts", "Arjun Reddy", "Powerlifting and physics, in that order."),
    ("zoya.speaks", "Zoya Ahmed", "Getting over stage fright, one talk at a time."),
    ("vikram.dad", "Vikram Iyer", "New dad. Learning patience in real time."),
]

# (username, domain, hours ago, title, before, now, took, proof, did, learned, progress)
POSTS = [
    ("aarav.runs", "physical", 2, "Ran my first 5K without stopping", "1.2 km walk-run", "5.0 km in 31:40", "7 weeks", "19 runs logged",
     "Couch-to-5K plan, three mornings a week before class. I skipped twice in week 3 and restarted the week instead of jumping ahead.",
     "Slowing down made me faster. Every run I could talk through was a run I finished.",
     {"kind": "line", "s": [1.2, 1.6, 2.0, 2.4, 3.0, 3.6, 4.2, 5.0], "unit": "km", "x": ["Wk 1", "Wk 8"]}),
    ("kabir.s", "social", 5, "Four Sunday dinners in a row with my parents, phones in another room", "Ate in my room", "4 family dinners", "1 month", "4 of 4 Sundays",
     "Asked my dad one question about his twenties every week. Last Sunday he talked for an hour about his first job in Pune.",
     "They were never too busy to talk. I just never asked anything they wanted to answer.",
     {"kind": "dots", "done": 4, "total": 4, "label": "Sundays at the table"}),
    ("priya.learns", "academic", 9, "Finally understood eigenvectors and finished the first six chapters of Strang", "0 problem sets", "84 problems solved", "5 weeks", "31 study sessions",
     "45-minute blocks, no phone on the desk. Explained each chapter out loud to an empty chair before moving on.",
     "If I cannot explain it to the chair, I do not understand it yet.",
     {"kind": "line", "s": [0, 10, 22, 35, 51, 66, 84], "unit": "problems", "x": ["Wk 1", "Wk 5"]}),
    ("diya.reads", "academic", 6, "Read 22 books this year after reading 2 last year", "2 books in 2025", "22 books so far", "11 months", "22 reviews written",
     "Twenty pages before bed, every night, and a paper book in my bag instead of scrolling on the metro.",
     "Twenty pages a day is a book every two weeks.",
     {"kind": "line", "s": [2, 5, 9, 13, 17, 22], "unit": "books", "x": ["Jan", "Nov"]}),
    ("sana.sleeps", "physical", 26, "21 nights of 7+ hours of sleep", "5h 10m avg", "7h 25m avg", "3 weeks", "21 nights tracked",
     "Phone charges in the kitchen. Lights off at 11:15 even on weekends. Swapped late reels for a paper book.",
     "My afternoon slump was not a personality trait.",
     {"kind": "line", "s": [5.2, 5.6, 6.1, 6.6, 7.0, 7.3, 7.4], "unit": "h sleep", "x": ["Night 1", "Night 21"]}),
    ("rohan.das", "social", 30, "Apologised to my best friend after a year of not speaking", "No contact", "Coffee on Saturday", "1 year, then 1 message", "1 hard conversation",
     'Wrote the message six times. Sent the shortest one. Said sorry without adding a "but".',
     "Pride cost me a year. The apology cost me two minutes.",
     {"kind": "steps", "steps": ["Wrote 6 drafts", "Sent the shortest", "Got a reply", "Coffee on Saturday"]}),
    ("zoya.speaks", "social", 28, "Spoke in front of 60 people at the college debate without notes", "Froze in class", "5-minute speech", "10 weeks", "9 practice talks",
     "Practised with two friends every Friday, then a bigger group, then the real stage.",
     "Fear got smaller every time I did the thing anyway.",
     {"kind": "steps", "steps": ["2 friends", "Class of 20", "Club of 35", "Stage, 60 people"]}),
    ("meera.builds", "academic", 50, "Shipped my first web app and got 12 real users from my hostel", "Tutorial projects", "Live app, 12 users", "6 weeks", "48 commits",
     "Built a mess-menu tracker in React. Asked friends to break it, fixed what they found, and deployed it on a Sunday.",
     "Finishing something small teaches more than starting something big.",
     {"kind": "line", "s": [0, 0, 2, 5, 8, 12], "unit": "users", "x": ["Wk 1", "Wk 6"]}),
    ("arjun.lifts", "physical", 52, "Deadlifted 1.5 times my body weight", "60 kg", "105 kg", "5 months", "62 sessions",
     "Linear progression, 2.5 kg a week, and I filmed every heavy set to check my back.",
     "Form first. The weight follows.",
     {"kind": "line", "s": [60, 70, 80, 90, 98, 105], "unit": "kg", "x": ["Month 1", "Month 5"]}),
    ("ishaan.v", "physical", 75, "From zero push-ups to fifteen in a row", "0 full push-ups", "15 in one set", "8 weeks", "40 sessions",
     "Wall push-ups, then knee push-ups, then negatives. Five sets every evening while the rice cooked.",
     "Tiny daily reps beat one heroic weekend workout.",
     {"kind": "line", "s": [0, 0, 1, 3, 6, 9, 12, 15], "unit": "push-ups", "x": ["Wk 1", "Wk 8"]}),
    ("ananya.grows", "academic", 96, "Solved my first LeetCode hard without hints", "Easy only", "1 hard, 23 mediums", "6 weeks", "27 sessions",
     "One problem a day before breakfast. Wrote the brute force first, every time, even when it felt slow.",
     "The brute force is not wasted time, it is the map.",
     {"kind": "line", "s": [0, 3, 7, 12, 18, 24], "unit": "solved", "x": ["Wk 1", "Wk 6"]}),
    ("ananya.grows", "social", 170, "Taught my mom to video call my nani on her own", "Called through me", "Calls nani herself", "2 weekends", "3 practice calls",
     "Made a paper card with three big steps and stuck it next to her phone charger.",
     "Patience looks a lot like writing things down.",
     {"kind": "steps", "steps": ["Made a step card", "Practice call 1", "Practice call 3", "Calls nani herself"]}),
    ("ananya.grows", "physical", 340, "Walked 8,000 steps a day for a month", "3,100 steps avg", "8,400 steps avg", "30 days", "30 of 30 days",
     "Took every phone call walking. Got off the bus one stop early. Kept the habit through exam week too.",
     "Movement fits into the day once I stop scheduling it separately.",
     {"kind": "line", "s": [3100, 4800, 6200, 7400, 8400], "unit": "steps/day", "x": ["Day 1", "Day 30"]}),
]

FOLLOWS = {
    "ananya.grows": ["aarav.runs", "kabir.s", "priya.learns", "sana.sleeps", "rohan.das", "meera.builds", "ishaan.v"],
    "priya.learns": ["ananya.grows", "diya.reads"],
    "diya.reads": ["ananya.grows", "priya.learns"],
    "zoya.speaks": ["ananya.grows"],
    "kabir.s": ["ananya.grows", "rohan.das"],
    "rohan.das": ["kabir.s", "ananya.grows"],
}


class Command(BaseCommand):
    help = "Create demo users and posts (password: growing123)."

    def add_arguments(self, parser):
        parser.add_argument("--password", default="growing123")
        parser.add_argument("--delete", action="store_true", help="Remove all demo users and their posts")

    @transaction.atomic
    def handle(self, *args, password, delete, **opts):
        handles = [u[0] for u in USERS]
        if delete:
            n, _ = User.objects.filter(username__in=handles).delete()
            self.stdout.write(self.style.WARNING(f"Deleted demo data ({n} rows)."))
            return

        users = {}
        for handle, name, bio in USERS:
            u, created = User.objects.get_or_create(
                username=handle,
                defaults={"email": f"{handle.replace('.', '_')}@demo.realsocial.app", "full_name": name, "bio": bio,
                          "domains": ["physical", "academic", "social"]},
            )
            if created:
                u.set_password(password)
                u.save()
            users[handle] = u

        now = timezone.now()
        made = 0
        for (handle, domain, hours, title, before, after, took, proof, did, learned, progress) in POSTS:
            author = users[handle]
            if Post.objects.filter(author=author, title=title).exists():
                continue
            p = Post.objects.create(author=author, domain=domain, title=title, before_value=before, after_value=after,
                                    time_taken=took, proof=proof, what_i_did=did, what_i_learned=learned, progress=progress)
            Post.objects.filter(pk=p.pk).update(created_at=now - timedelta(hours=hours))
            made += 1

        for a, targets in FOLLOWS.items():
            for b in targets:
                Follow.objects.get_or_create(follower=users[a], following=users[b])

        # A few reactions and a question so Activity is not empty
        mine = Post.objects.filter(author=users["ananya.grows"])
        first = mine.filter(title__startswith="Solved").first()
        if first:
            for h in ["priya.learns", "diya.reads", "meera.builds", "kabir.s"]:
                Reaction.objects.get_or_create(post=first, user=users[h], kind="inspired")
            Question.objects.get_or_create(post=first, asker=users["kabir.s"],
                                           defaults={"body": "How did you stay consistent before breakfast?"})
        walk = mine.filter(title__startswith="Walked").first()
        if walk:
            Reaction.objects.get_or_create(post=walk, user=users["meera.builds"], kind="tries")
        for p in Post.objects.exclude(author=users["ananya.grows"])[:8]:
            for h in ["aarav.runs", "priya.learns", "rohan.das"]:
                if users[h] != p.author:
                    Reaction.objects.get_or_create(post=p, user=users[h], kind="inspired")

        self.stdout.write(self.style.SUCCESS(
            f"Demo ready: {len(users)} people, {made} new posts. Log in as ananya.grows / {password}"
        ))
