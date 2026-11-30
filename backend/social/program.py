"""The Accelerator personal program: its questions, and validation of answers.

This list is the single source of truth. The API sends it to the app, which
builds the form from it, and every submitted answer is checked against it.
To add, remove or reword a question, edit SECTIONS below.

Question types:
  text, textarea, email, tel   free text (max_length)
  number                       whole number between min and max
  choice                       one of options
  multi                        one or more of options
  scale                        whole number between min and max, shown as a slider
  sport                        {"plays": bool, "which": str}
  goals                        list of 1-3 short texts
"""
import re

YEARS = ["1st", "2nd", "3rd", "4th", "Postgrad"]
AREAS = ["Academic", "Social", "Physical"]

SECTIONS = [
    {"key": "about", "title": "About you", "questions": [
        {"key": "full_name", "label": "Full name", "type": "text", "max_length": 80},
        {"key": "whatsapp", "label": "WhatsApp number", "help": "For the program's WhatsApp group.", "type": "tel"},
        {"key": "email", "label": "Email", "type": "email"},
        {"key": "age", "label": "Age", "type": "number", "min": 10, "max": 100},
        {"key": "city", "label": "City", "type": "text", "max_length": 60},
    ]},
    {"key": "academic", "title": "Academic", "questions": [
        {"key": "college", "label": "Which college are you in?", "type": "text", "max_length": 120},
        {"key": "year", "label": "Which year are you in?", "type": "choice", "options": YEARS},
        {"key": "field", "label": "What's your field or branch?", "type": "text", "max_length": 80},
        {"key": "studies_feeling", "label": "How do you feel about your studies right now?", "type": "choice",
         "options": ["Struggling", "Average", "Doing well", "Excelling"]},
        {"key": "study_hours", "label": "How many hours a day do you study outside class?", "type": "number", "min": 0, "max": 16},
        {"key": "skill", "label": "What skill do you most want to learn in the next 3 months?",
         "help": "e.g. coding, design, finance, public speaking", "type": "text", "max_length": 80},
        {"key": "career_goal", "label": "What's your main career goal?", "type": "choice",
         "options": ["Placement", "Higher studies", "Startup", "Government exam", "Not sure yet"]},
    ]},
    {"key": "social", "title": "Social", "questions": [
        {"key": "close_friends", "label": "Do you have close friends in college?", "type": "choice",
         "options": ["None", "1–2", "3–5", "More than 5"]},
        {"key": "enjoy_friends", "label": "Do you enjoy spending time with them?", "type": "choice",
         "options": ["Yes, a lot", "Sometimes", "Not really"]},
        {"key": "friends_help_grow", "label": "Do you feel your friends help you grow?", "type": "choice",
         "options": ["Yes", "Somewhat", "No"]},
        {"key": "hangout_friends", "label": "How often do you hang out with friends in person?", "type": "choice",
         "options": ["Daily", "Weekly", "Monthly", "Rarely"]},
        {"key": "family_time", "label": "How often do you spend quality time with your family?", "type": "choice",
         "options": ["Daily", "Weekly", "Rarely"]},
        {"key": "social_media_hours", "label": "How many hours a day do you spend on social media?", "type": "choice",
         "options": ["Under 1", "1–3", "3–5", "Over 5"]},
        {"key": "meet_new_people", "label": "Would you like to meet new, like-minded people?", "type": "choice",
         "options": ["Yes", "Maybe", "No"]},
    ]},
    {"key": "physical", "title": "Physical", "questions": [
        {"key": "sport", "label": "Do you play any sport? Which one?", "type": "sport"},
        {"key": "exercise", "label": "How often do you exercise?", "type": "choice",
         "options": ["Never", "1–2 times a week", "3–5 times a week", "Daily"]},
        {"key": "sleep_hours", "label": "How many hours do you sleep on most nights?", "type": "number", "min": 0, "max": 14},
        {"key": "energy", "label": "How would you rate your energy during the day?", "type": "scale", "min": 1, "max": 5,
         "low": "Very low", "high": "Very high"},
        {"key": "fitness_goal", "label": "What's your fitness goal?", "type": "choice",
         "options": ["Lose weight", "Build muscle", "Stamina", "Stay active", "Learn a sport"]},
    ]},
    {"key": "goals", "title": "Goals", "questions": [
        {"key": "top_goals", "label": "What are your top 3 goals for the next 6 months?", "type": "goals"},
        {"key": "blockers", "label": "What is stopping you right now?", "help": "Pick all that apply.", "type": "multi",
         "options": ["Time", "Motivation", "Guidance", "Money", "Company"]},
        {"key": "focus_area", "label": "Which area do you want to grow most?", "type": "choice", "options": AREAS},
        {"key": "commitment", "label": "How committed are you, from 1 to 10?", "type": "scale", "min": 1, "max": 10,
         "low": "Just curious", "high": "All in"},
        {"key": "anything_else", "label": "Anything else we should know?", "type": "textarea", "max_length": 1000,
         "required": False},
    ]},
]

QUESTIONS = {q["key"]: q for s in SECTIONS for q in s["questions"]}
# Indian mobile: 10 digits starting 6-9, optionally written with +91 / 91 / 0 in front
PHONE = re.compile(r"^(?:\+?91|0)?[6-9][0-9]{9}$")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def clean_answers(data: dict) -> tuple[dict, dict]:
    """Return (clean answers, errors by question key). Unknown keys are dropped."""
    out, errors = {}, {}
    for key, q in QUESTIONS.items():
        v = data.get(key)
        required = q.get("required", True)
        t = q["type"]
        empty = v is None or v == "" or v == [] or (t == "sport" and not isinstance(v, dict))
        if empty:
            if required:
                errors[key] = "Please answer this."
            continue
        try:
            if t in ("text", "textarea", "email", "tel"):
                v = str(v).strip()
                if not v and required:
                    raise ValueError("Please answer this.")
                if len(v) > q.get("max_length", 200):
                    raise ValueError(f"Keep it under {q.get('max_length', 200)} characters.")
                if t == "email" and not EMAIL.match(v):
                    raise ValueError("Enter a valid email address.")
                if t == "tel":
                    digits = re.sub(r"[\s\-()]", "", v)
                    if not PHONE.match(digits):
                        raise ValueError("Enter a 10-digit Indian mobile number, e.g. +91 98765 43210.")
                    v = "+91 " + digits[-10:-5] + " " + digits[-5:]  # store one consistent format
            elif t in ("number", "scale"):
                if isinstance(v, bool) or float(v) != int(float(v)):
                    raise ValueError("Enter a whole number.")
                v = int(float(v))
                if not q["min"] <= v <= q["max"]:
                    raise ValueError(f"Enter a number from {q['min']} to {q['max']}.")
            elif t == "choice":
                if v not in q["options"]:
                    raise ValueError("Pick one of the options.")
            elif t == "multi":
                if not isinstance(v, list) or not v or any(x not in q["options"] for x in v):
                    raise ValueError("Pick at least one option.")
                v = [o for o in q["options"] if o in v]  # keep option order, drop duplicates
            elif t == "sport":
                plays = bool(v.get("plays"))
                which = str(v.get("which", "")).strip()[:60]
                if plays and not which:
                    raise ValueError("Tell us which sport.")
                v = {"plays": plays, "which": which if plays else ""}
            elif t == "goals":
                if not isinstance(v, list):
                    raise ValueError("Add at least one goal.")
                v = [str(g).strip()[:120] for g in v if str(g).strip()][:3]
                if not v:
                    raise ValueError("Add at least one goal.")
        except (TypeError, ValueError) as e:
            errors[key] = str(e) if str(e) and not str(e).startswith(("could not", "invalid literal")) else "Check this answer."
            continue
        out[key] = v
    return out, errors
