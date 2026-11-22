# Real Social

A social app where people only post growth: a before, a now, what it took and what they learned, across three domains (Physical, Academic, Social).

- **frontend/**: React 18 + Vite. The screens from the prototype: feed, composer with Before/Now photos, profile, search, activity, login and sign-up.
- **backend/**: Django 5.2 + Django REST Framework. Accounts and login (Django's own auth with JWT tokens), posts, reactions, follows, "Ask how" questions, reports, levels and streaks, photo uploads to Cloudinary.
- **Database**: Supabase Postgres (through `DATABASE_URL`).
- **Photos**: Cloudinary. The browser sends photos to Django, and Django uploads them to Cloudinary, so the Cloudinary secret never leaves the server.
- **Hosting**: Render, with the API in Singapore (Docker + Gunicorn) and the React site as a static site. `render.yaml` sets both up.

```
real-social-app/
├── render.yaml              Render Blueprint (creates both services)
├── backend/
│   ├── .env.example         copy to .env and fill in
│   ├── requirements.txt
│   ├── Dockerfile, start.sh Docker image for Render (runs migrations, then Gunicorn)
│   ├── config/              Django settings and URLs
│   ├── accounts/            users, login, sign-up, follows, profile photo
│   └── social/              posts, reactions, questions, reports, feed, stats, Cloudinary upload
└── frontend/
    ├── .env.example         copy to .env (only the API address goes here)
    ├── package.json
    └── src/                 React app (pages/, components/, api.js, styles.css)
```

---

## 1. Install the tools (once)

| Tool | Version | Check with |
| --- | --- | --- |
| Python | 3.11, 3.12 or 3.13 | `python --version` |
| Node.js | 20 or newer | `node --version` |
| Git | any | `git --version` |

---

## 2. Run it on your laptop

The app works straight away with no accounts at all: without `DATABASE_URL` it uses a local SQLite file, and without `CLOUDINARY_URL` it saves photos in `backend/media/`. Get it running first, then connect Supabase and Cloudinary.

### Backend (terminal 1)

```bash
cd backend
python -m venv .venv

# Windows:
.venv\Scripts\activate
# macOS / Linux:
source .venv/bin/activate

pip install -r requirements.txt

# Windows: copy .env.example .env
cp .env.example .env
```

The example file is ready for a first run as it is: `DEBUG=True`, and `DATABASE_URL` and `CLOUDINARY_URL` empty. Then:

```bash
python manage.py migrate
python manage.py seed_demo          # optional: 12 demo people and their posts
python manage.py createsuperuser    # optional: an admin login for /admin/
python manage.py runserver
```

The API is now at http://localhost:8000. Check http://localhost:8000/api/health/ shows `{"ok": true}`.

### Frontend (terminal 2)

```bash
cd frontend
npm install

# Windows: copy .env.example .env
cp .env.example .env               # it already points at http://localhost:8000

npm run dev
```

Open http://localhost:5173. Create an account, or log in as the demo user **ananya.grows** with password **growing123** if you ran `seed_demo`.

---

## 3. Connect Supabase (the real database)

1. Create a free project at https://supabase.com. Pick the **Southeast Asia (Singapore)** region so it sits next to your Render server. Save the database password somewhere safe.
2. In the project, click **Connect** (top bar). Under **Connection string**, choose **URI** and the **Session pooler** option.
   - Use the **Session pooler**, not "Direct connection". The direct one only works over IPv6, which Render does not support.
3. Copy the string. It looks like:
   ```
   postgresql://postgres.abcdefghijkl:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
   ```
4. Replace `[YOUR-PASSWORD]` with your database password (no square brackets). If the password contains `@ # / ? % :` or spaces, URL-encode those characters (for example `@` becomes `%40`), or reset it in Supabase to letters and numbers only.
5. Put it in `backend/.env` as `DATABASE_URL=...`, then run:
   ```bash
   python manage.py migrate
   python manage.py seed_demo        # optional
   ```
   The tables now exist in Supabase (Table Editor shows `accounts_user`, `social_post` and so on).

You only use Supabase as a Postgres database. Logins are handled by Django, so you don't need to turn anything on in Supabase Auth.

---

## 4. Connect Cloudinary (photos)

1. Create a free account at https://cloudinary.com.
2. On the dashboard (Programmable Media > Dashboard, or Settings > API Keys) copy the **API environment variable**. It looks like:
   ```
   CLOUDINARY_URL=cloudinary://123456789012345:AbCdEfGhIjKlMnOpQrStUvWxYz@your-cloud-name
   ```
3. Paste it into `backend/.env`. Restart `python manage.py runserver`.

New photos now go to Cloudinary, into the folders `real-social/avatars/<user id>/` and `real-social/posts/<user id>/`. Profile photos are cropped to 512×512 around the face, post photos are limited to 1600 px wide, and Cloudinary picks the best format and quality for each device. Only JPG, PNG and WebP up to 5 MB are accepted (change `MAX_UPLOAD_MB` to adjust).

The Cloudinary URL never goes in `frontend/.env`. Everything in the frontend is public.

---

## 5. Deploy on Render

### 5.1 Put the code on GitHub

```bash
cd real-social-app
git init
git add .
git commit -m "Real Social app"
```

Create an empty repository on GitHub (for example `real-social`), then:

```bash
git remote add origin https://github.com/<your-username>/real-social.git
git branch -M main
git push -u origin main
```

`.gitignore` already keeps `.env`, `node_modules`, `.venv` and the local database out of GitHub. Before pushing, run `git status` and check that no `.env` file is listed.

### 5.2 Create both services with the Blueprint

1. Sign in at https://render.com with GitHub.
2. Click **New > Blueprint**, pick your repository, and click **Apply**. Render reads `render.yaml` and creates:
   - **real-social-api**: the Django API (Docker, Singapore, free plan)
   - **real-social-web**: the React site (static site)
3. Render asks for the values marked `sync: false`. Fill them in:

| Service | Key | Value |
| --- | --- | --- |
| real-social-api | `DATABASE_URL` | your Supabase Session pooler URI |
| real-social-api | `CLOUDINARY_URL` | your Cloudinary URL |
| real-social-api | `CORS_ALLOWED_ORIGINS` | `https://real-social-web.onrender.com` (your site's address) |
| real-social-api | `FRONTEND_URL` | the same address |
| real-social-api | `DJANGO_SUPERUSER_USERNAME` / `_EMAIL` / `_PASSWORD` | optional admin login (use a strong password) |
| real-social-web | `VITE_API_URL` | `https://real-social-api.onrender.com` (your API's address) |

Render gives each service a fixed address based on its name, shown at the top of the service page. If a name was taken, Render adds a few characters (like `real-social-api-x7k2.onrender.com`). In that case, put the real addresses into `CORS_ALLOWED_ORIGINS`, `FRONTEND_URL` and `VITE_API_URL`, and redeploy.

`SECRET_KEY` is generated by Render automatically.

4. Wait for both deploys to go green. Each time the API starts, it runs `migrate` by itself, so the tables are always up to date.
5. Open `https://<your-api>.onrender.com/api/health/`, which should show `{"ok": true, ...}`. Then open your site's address and sign up.

### 5.3 After changing settings

- Changed `VITE_API_URL`? It is baked into the site when it is built, so open **real-social-web > Manual Deploy > Clear build cache & deploy**.
- Changed an API variable? Render restarts the API automatically.
- Every `git push` to `main` redeploys both services.

### 5.4 Demo data on Render (optional)

Either run `python manage.py seed_demo` on your laptop while `backend/.env` points at the Supabase `DATABASE_URL` (it writes straight into the same database), or add `SEED_DEMO=true` to the API's environment for one deploy and then remove it. Delete the demo data later with `python manage.py seed_demo --delete`.

### Good to know about the free plans

- A free Render web service sleeps after about 15 minutes with no visitors. The first request after that takes around 30 to 60 seconds while it wakes up. A paid instance (Starter) stays awake.
- Free Supabase projects pause after a week without activity. Open the Supabase dashboard to resume it.
- The free Render plan has no shell, which is why migrations and the admin user are handled in `start.sh`.

---

## 6. Admin panel

Go to `https://<your-api>/admin/` (or http://localhost:8000/admin/) and log in with the superuser. From there you can see every user and post, and review **Reports**: tick "resolved", or delete the post.

---

## 7. How it works

### Login

- Sign-up and login go to Django. Passwords are hashed with Django's PBKDF2 hasher and checked against Django's password rules (8+ characters, not too common, not all numbers).
- Django returns two JWT tokens. The access token lasts 30 minutes, and the refresh token lasts 14 days and is renewed on use. "Keep me logged in" stores them in `localStorage`. Without it they are kept in `sessionStorage` and cleared when the tab closes.
- Logging out blacklists the refresh token on the server.
- Forgot password sends an email with a reset link. Without `EMAIL_HOST` set, the email is printed in the backend terminal, so you can copy the link while testing. For real emails, set the `EMAIL_*` variables (Gmail works with an App Password, or use a service such as Brevo or Resend over SMTP).

### Rules enforced on the server

- **Growth check**: every post needs a domain, a title of 8+ characters, before and now values, 40+ characters on what you did and 10+ on what you learned. Words that read like highlights ("vacation", "haul", "selfie"…) are rejected. The composer shows the same check live.
- Only the author can edit or delete a post. Only the author can answer an "Ask how" question.
- One reaction of each kind per person per post, and one report per person per post. You can't follow yourself.
- **Rate limits**: 10 per minute for login, sign-up and password reset; 30 photo uploads per hour; 30 new posts per hour; 300 requests per minute overall per user.
- Uploaded files are opened with Pillow to make sure they are real images before they reach Cloudinary.
- With `DEBUG=False`: HTTPS only, secure cookies, HSTS, no-sniff and anti-framing headers.

### Levels, streaks and balance

These are worked out from posts (`backend/social/stats.py`): 40 points per post, a new level every 100 points per domain, the overall level is the sum of the three. A streak counts consecutive weeks with at least one post. The balance triangle counts posts in the last 30 days.

### API

All paths start with `/api/`. Everything except sign-up, login, refresh, password reset and health needs `Authorization: Bearer <access token>`.

| Method | Path | What it does |
| --- | --- | --- |
| POST | `auth/register/` | `{full_name, username, email, password, domains}` → user + tokens |
| POST | `auth/login/` | `{login, password}` (email or username) → user + tokens |
| POST | `auth/refresh/` | `{refresh}` → new tokens |
| POST | `auth/logout/` | `{refresh}` → blacklists it |
| POST | `auth/password-reset/` | `{email}` |
| POST | `auth/password-reset/confirm/` | `{uid, token, new_password}` |
| GET / PATCH | `me/` | your profile (`full_name`, `bio`, `domains`) |
| POST | `me/password/` | `{current_password, new_password}` |
| POST / DELETE | `me/avatar/` | upload (multipart field `avatar`) or remove your photo |
| GET | `users/?q=pri` | search by username or name (no `q` = suggestions) |
| GET | `users/<username>/` | a profile |
| POST / DELETE | `users/<username>/follow/` | follow / unfollow |
| GET | `users/<username>/posts/?domain=` | someone's posts |
| GET | `users/<username>/stats/` | someone's levels and streaks |
| GET | `feed/?scope=following\|everyone&domain=&page=` | the feed, 20 per page |
| POST | `posts/` | new post (multipart: text fields + optional `photo_before`, `photo_after`, `progress` JSON) |
| GET / PATCH / DELETE | `posts/<id>/` | one post (edit and delete: author only) |
| POST / DELETE | `posts/<id>/react/` | `{kind: "inspired" \| "tries"}` |
| GET / POST | `posts/<id>/questions/` | list / ask "how" (`{body}`) |
| POST | `questions/<id>/answer/` | `{answer}` (post author only) |
| POST | `posts/<id>/report/` | `{reason}` |
| GET | `home/` | today's pulse and your circle's streaks |
| GET | `stats/me/` | your levels, streaks, balance |
| GET | `activity/` | reactions, follows and questions on your stuff |
| POST | `activity/seen/` | clears the Activity badge |
| GET | `health/` | `{ok: true}` for Render's health check |

---

## 8. Troubleshooting

| What you see | What to do |
| --- | --- |
| Site says "Cannot reach the server" | Check `VITE_API_URL` in `frontend/.env` (or on Render) is the API's address with `https://` and no slash at the end, then rebuild the site. On Render, the API may be waking up: wait a minute. |
| Browser console shows a **CORS** error | Add the site's exact address (with `https://`, no trailing slash) to `CORS_ALLOWED_ORIGINS` on the API. |
| `SECRET_KEY is not set` or `DATABASE_URL is not set` | Add it to `backend/.env` (or Render's environment). For local testing, `DEBUG=True` lets both be empty. |
| `could not translate host name` / `Network is unreachable` from Postgres | You used Supabase's Direct connection. Switch to the **Session pooler** URI. |
| `password authentication failed` | Wrong database password, or it has special characters that need URL-encoding. |
| `Bad Request (400)` on the API in production | The hostname isn't in `ALLOWED_HOSTS`. Render's own hostname is added automatically; add any custom domain yourself. |
| Photo upload fails | Check `CLOUDINARY_URL` is set on the API and has no spaces or quotes. Photos must be JPG, PNG or WebP under 5 MB. |
| Refreshing a page like `/profile` on Render shows "Not Found" | The rewrite rule in `render.yaml` handles this. If you created the static site by hand, add a Rewrite rule: source `/*`, destination `/index.html`. |
| `pip install` fails on `psycopg` | Upgrade pip (`python -m pip install --upgrade pip`) and use Python 3.11 to 3.13. |

---

## 9. What's next

Ideas from the plans that are not built yet:

- Google sign-in (for example with `django-allauth`) and email verification on sign-up
- Installable web app (PWA) with `vite-plugin-pwa`
- Android APK with Capacitor, wrapping the same `frontend/` build
- Faster partial-name search with a Postgres trigram index once there are many users
- Editing a post's text from the app (the API already supports `PATCH posts/<id>/`)
