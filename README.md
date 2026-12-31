# Foyez AI Voice Assistant

**Talk to your Windows PC. It listens, answers, types and clicks for you — free.**

Foyez AI Voice Assistant is a free voice assistant for Windows, created by
**Foyez Ahmed**, a Bangladeshi builder living in Germany. It runs smoothly
even on a low-quality PC, because the heavy AI work happens in the cloud.

> Inspired by SkyDive — built free for Windows so everyone can use voice
> control. This is an independent project by Foyez Ahmed; it is not made
> or endorsed by SkyDive/OpenAI, and no proprietary SkyDive code is used.

🌐 **Website:** https://muse.ai/s/foyez-ai-voice-assistant-xnxf6xxxq67xg6xlp/RA7RjOepD_LLZgke8AIwXbKGXui1qG8g16Q_uHY5l24

📢 **Telegram Channel:** https://t.me/foyezappsai · 💬 **Telegram Community:** https://t.me/foyezappsaicommunity

## What it does

- 🎙️ **Live voice conversation** — speak naturally (Bangla, Hindi, English
  and more); it answers out loud with an animated AI face, transcript beside
  the face so nothing is covered.
- 🖱️ **Voice PC control** — open apps, click, type and scroll by voice,
  with a visible glowing cursor that shows exactly where it clicks.
  Typing is verified on screen and retried if it lands in the wrong box.
- 🛑 **Esc rescue key** — press `Esc` any time to stop it instantly.
- 🩺 **Self Check** — ask *"What's wrong?"* and the assistant checks itself
  (internet, API key, microphone, voice, typing control, backup AI) and
  tells you the problem and the exact fix, on screen and out loud. It also
  announces a detected problem once on its own — never repeatedly.
- 🔌 **Real connections** — add your own free API keys (Gemini as the voice
  brain; Groq, OpenRouter, Cerebras, Mistral, SambaNova, NVIDIA as backup),
  connect email for spoken new-email alerts, and a Telegram bot for phone
  commands. Keys stay only on your PC.
- 💾 **Memory** — it remembers your notes and past conversations locally,
  with optional free cloud sync you control.
- 🧰 **Tools** — translator, reminders, notes, image maker, email writer,
  file help, weather/news/music, system info and a local offline mode.
- ⬆️ **Built-in update** — check, download and install new versions from
  inside the app; your keys and memory are kept.

Safety: sending messages, deleting, buying and passwords always ask first
or stay blocked. You choose **Full PC control** or **Ask before action**
in Settings.

## How to run & activate (step by step)

1. **Download** the latest Windows zip from
   [Releases](https://github.com/foyezahmed85-star/foyez-ai-voice-assistant/releases).
2. **Extract** the zip, open the folder and double-click **`INSTALL.bat`**
   (or the app icon). If Windows shows a blue protection screen, click
   **More info → Run anyway** (the app is not code-signed yet).
3. **Get your free key:** in the app open **Tools → Free API Keys → Gemini**,
   sign in with Google, click **Create API key** and copy the key.
   It is free — **never give a card**.
4. **Activate:** click the sleeping AI face, paste your key and press
   **Save and wake up**. The key is stored only on your PC.
5. **Talk:** just speak. Try *"Open YouTube"*, *"Write my name in Notepad"*,
   *"What is the weather?"* Click the face again to sleep/wake.
6. **Permissions:** in **Settings** choose Full PC control or Ask before
   action. Voice/mic on-off buttons are under the face; the optional
   "Hey Foyez" wake word is in Settings.
7. **Something wrong?** Ask *"What's wrong?"* or open **Tools → Self Check**
   — the assistant will say the problem and the exact fix.
8. **Update:** open **Update → Check for update** any time.

No account or email login is needed to use the app.

## Screenshots

| Home | Getting Started |
|---|---|
| ![Home](screenshots/1-home-v6.png) | ![Getting Started](screenshots/2-getting-started.png) |

| Tools | Self Check |
|---|---|
| ![Tools](screenshots/3-tools.png) | ![Self Check](screenshots/4-self-check.png) |

## Tech

Electron (Windows x64) · Gemini Live voice · native Windows input via
koffi/SendInput with a glowing cursor overlay · local memory with optional
Supabase cloud sync · auto-update from GitHub Releases.

## Credits & license

- Created by **Foyez Ahmed**.
- Inspired by SkyDive (see note above). Open-source SkyDive alternatives
  exist under Apache-2.0/MIT, but this app's code is original; the input
  technique is inspired by [Opensky](https://github.com/saadkamal/opensky)
  (MIT License).
- Free to download and use. Bring your own free API keys; free limits of
  those providers can change, and when a free limit ends nothing is charged.
