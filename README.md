<p align="center"><img src="assets/icons/icon-512.png" width="140" alt="بقولك ايه logo"></p>

<h1 align="center">بقولك ايه · Ba’ollak Eh</h1>
<p align="center"><i>Egyptian for “hey, listen…”</i><br>A microblogging Progressive Web App inspired by Twitter — say what’s on your mind in 280 characters.</p>

<p align="center"><b>🔗 Live: <a href="https://baqollak-eh.web.app">baqollak-eh.web.app</a></b></p>

## Features

| Feature | Details |
|---|---|
| **Posts** | Up to 280 characters, images, polls, `#hashtags`, `@mentions`, links — in any language (Arabic flows right-to-left automatically) |
| **Audience** | Public, or **followers only** 🔒 |
| **Interactions** | Like ❤️, Repost 🔁, Quote, Reply 💬, Bookmark 📌, Share |
| **Counters** | Likes, reposts and replies next to each button; a post’s page shows separate counts for reposts, quotes, likes and replies |
| **Following** | Follow / unfollow, followers & following lists |
| **Privacy** | Mute, block, remove a follower |
| **Guests** | People without an account can read public posts only |
| **More** | “For you” & “Following” timelines, trends, search, notifications, pinned posts, delete, reply threads, light/dark theme |
| **Real-time** | Everything syncs live between users through Cloud Firestore |
| **PWA** | Installable on phone and desktop, works offline (service worker + Firestore offline cache) |

## Visual identity

| Token | Color | Use |
|---|---|---|
| Ink | `#1B1530` | Text, outlines |
| Paper | `#FFF6E9` | Background |
| Coral | `#FF5B3A` | Primary actions |
| Lime | `#D4F53C` | Highlights |
| Grape | `#7B5CFF` | Brand, links |

Soft neo-brutalism: thick outlines, offset shadows, and every user gets a “vibe color” shown on their avatar and posts.
The logo is a speech bubble with curious side-eyes plus a dot underneath — together they form the Arabic letter **ب**.

Fonts: [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) (headings), [Readex Pro](https://fonts.google.com/specimen/Readex+Pro) (body, Latin + Arabic), [Lalezar](https://fonts.google.com/specimen/Lalezar) (Arabic wordmark).

## Tech

- Plain HTML / CSS / JavaScript (ES modules) — no build step
- **Firebase Authentication** (email + password)
- **Cloud Firestore** with live listeners and security rules in [`firestore.rules`](firestore.rules)
- **Firebase Hosting**

## Run locally

```bash
python -m http.server 5173
# open http://localhost:5173
```

## Deploy

```bash
npm i -g firebase-tools
firebase login
firebase deploy --only firestore,hosting
```

## Project structure

```
index.html              App page
manifest.webmanifest    PWA manifest
sw.js                   Service worker (offline app shell)
css/style.css           All styles
js/app.js               Router, views, interactions
js/store.js             Data layer (Firebase Auth + Firestore, live cache)
js/firebase-config.js   Firebase web config (public by design)
js/ui.js                Helpers (modals, toasts, formatting)
js/icons.js             SVG icons and logo
firestore.rules         Database security rules
firebase.json           Hosting + Firestore config
```
