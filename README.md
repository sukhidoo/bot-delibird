# Giveaway Bot

A small Discord bot for Pokémon GO community giveaways.

| Command | How to use | What it does |
|---|---|---|
| `/giveaway` | Type it in any channel | Posts the giveaway announcement (prize, end time, nickname rule) and adds the 🎁 reaction |
| **Export Giveaway Entries** | Right-click the post → Apps | Privately sends you everyone who reacted, as **server nicknames A–Z**, plus a `.txt` file to copy from |
| **Pick Giveaway Winner** | Right-click the post → Apps | Publicly picks one random winner from people still in the server. Run again to reroll |
| `/whisper` | Type it, pick the member (or paste their user ID), type the message | The bot DMs that person. Nothing is posted in the channel; only you see the confirmation |

Only people with **Manage Server** can see or use these commands. Bots and people who left the server are never picked.

---

## 1. Create the bot in Discord

1. Go to https://discord.com/developers/applications → **New Application** → name it (e.g. "Giveaway Bot").
2. Left menu → **Bot** → **Reset Token** → copy the token somewhere safe. (Don't share it or put it on GitHub.)
3. Left menu → **OAuth2** → **URL Generator**:
   - Scopes: **bot** and **applications.commands**
   - Bot permissions: **View Channels, Send Messages, Embed Links, Attach Files, Read Message History, Add Reactions**
4. Copy the URL at the bottom, open it, and add the bot to your server.

No privileged intents need to be turned on.

## 2. Put the code on GitHub (in the browser)

1. On GitHub, click **+** → **New repository** → name it `giveaway-bot` → **Private** → **Create repository**.
2. Click **uploading an existing file**, drag in `index.js`, `package.json`, `.env.example`, `.gitignore`, `README.md` → **Commit changes**.
   - Files starting with a dot can be hidden on Windows. If `.gitignore` won't drag in, use **Add file → Create new file**, name it `.gitignore`, and paste in its two lines.

## 3. Run it on your server (PowerShell + SSH, same as Leon)

```bash
ssh youruser@your-server
git clone https://github.com/YOUR-USERNAME/giveaway-bot.git
cd giveaway-bot
npm install
cp .env.example .env
nano .env          # paste your token after DISCORD_TOKEN=, then Ctrl+O, Enter, Ctrl+X
```

Start it so it keeps running after you log out:

```bash
npm install -g pm2       # skip if you already use pm2 for Leon
pm2 start index.js --name giveaway-bot
pm2 save
```

Check it's working: `pm2 logs giveaway-bot` should show `Logged in as ...` and `Commands registered in "..."`.

> Private repo? `git clone` will ask for your GitHub username and a **personal access token** as the password (GitHub → Settings → Developer settings → Personal access tokens). If Leon is already cloned on this server, use the same method you used for Leon.

## 4. Updating later

1. Edit the file on GitHub (open it → pencil icon → **Commit changes**), or upload a new version.
2. On the server:

```bash
cd ~/giveaway-bot
git pull
npm install              # only needed if package.json changed
pm2 restart giveaway-bot
```

## Settings

`.env` on the server:

- `DISCORD_TOKEN` — required
- `GIVEAWAY_EMOJI` — optional, defaults to 🎁
- `WHISPER_CHANNEL_ID` — optional; if set, `/whisper` only works in that channel
