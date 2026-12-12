<p align="center">
  <img src="public/largeIcon.png" width="120" height="120" alt="HearthNG Logo" />
</p>

<h1 align="center">HearthNG for LG webOS</h1>

<p align="center">
  <b>Next-generation, ultrafast, and calm home screen launcher for LG webOS Smart TVs</b><br>
  Engineered for True Black OLED, instant responsiveness, active HDMI signal LEDs, and deep hardware control.
</p>

<p align="center">
  <a href="https://github.com/emoorpheus/HearthNG/releases/latest"><img src="https://img.shields.io/github/v/release/emoorpheus/HearthNG?style=flat-square&color=10B981" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/webOS-3.x%20--%2025%2B-brightgreen.svg?style=flat-square" alt="Supported webOS" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="License" /></a>
  <img src="https://img.shields.io/badge/lang-English%20%7C%20Русский-orange.svg?style=flat-square" alt="Languages" />
</p>

<p align="center">
  <a href="README.ru.md"><b>🇷🇺 Читать документацию на русском языке</b></a>
</p>

---

## 🌟 Overview

**HearthNG** is a modernized, independent fork of [Hearth for webOS](https://github.com/rudra-avatar/Hearth), designed to liberate LG Smart TVs from bloated, advertising-heavy, and sluggish factory interfaces.

Where stock LG Home bombards you with sponsored banners, auto-playing video teasers, and multi-row carousels, HearthNG delivers instantaneous boot times, fluid 60/120 fps animations, a minimalist clock and weather widget, and single-row app access — all navigation operable with standard directional keys or the Magic Remote pointer.

<p align="center">
  <img src="docs/screenshots/en/hero.png" width="90%" alt="HearthNG Home Screen (OLED Black)" />
  <br>
  <i>Home screen with True Black (#000000) OLED theme, minimalist clock and weather widget, and single-row app access</i>
</p>

---

## ✨ Key Innovations

### 1. webOS 24/25 Boot Race Condition Elimination (`Helper 18-ng8`)
On modern LG webOS versions (webOS 24 and 25, such as OLED C4, G4, and M5 series), LG Home was converted into an isolated background Flutter process (`flutter-client -i com.webos.app.home`). On stock launchers, a severe race condition occurred: if you turned on the TV and immediately opened an app or switched inputs, LG SAM (`LAUNCH_LASTAPP`) spawned LG Home in the background, which then violently popped up over your active app and terminated it.

HearthNG introduces the **Helper 18-ng8** architecture:
- **`boot_freeze_monitor`**: Freezes `flutter-client` with a targeted `SIGSTOP` signal during boot until the system completely settles.
- **`collision recovery`**: Continuously monitors window focus and instantly recovers your foreground app if LG Home attempts to steal focus.
- **Adaptive `empty_counts` polling**: Reduces CPU overhead to virtually zero during idle.
- **Watchdog Supervisor (`guard.sh`)**: Recovers the helper automatically if terminated, with graceful fallback.

### 2. Active HDMI Signal Indicator
<p align="center">
  <img src="docs/screenshots/hearthng-hdmi-indicator.png" width="85%" alt="Active HDMI Signal Indicator on PS5 and Switch 2" />
  <br>
  <i>Neon-green status LED on HDMI tiles with active video signal</i>
</p>

HearthNG polls real-time hardware status via webOS External Input Manager (`com.webos.service.eim/getAllInputStatus`). When a connected console (PlayStation 5, Nintendo Switch, Xbox) or PC is powered on and transmitting an active video stream, a vivid **neon-green status LED** illuminates directly on its HDMI tile.

> You can see at a glance whether your gaming PC or console is awake before switching inputs.

### 3. Block LG OTA Update Pop-ups (Rooted TVs)
<p align="center">
  <img src="docs/screenshots/en/settings-noupdate.png" width="85%" alt="Block LG update toggle in Settings" />
  <br>
  <i>One-click LG OTA update blocker in Settings → System → TV start</i>
</p>

Firmware updates from LG frequently patch root exploits and break custom Homebrew Channel services. HearthNG includes a one-click toggle in *Settings &rarr; System &rarr; TV start* that halts and disarms `/usr/sbin/update`, shielding your TV against involuntary OTA updates while keeping all homebrew services active.

### 4. Pure OLED Black Architecture
Designed specifically for high-end OLED displays (LG OLED B/C/G/M series, Titan Army Mini-LED):
- Flat, true `#000000` pitch black background without gray gradients, noise, or light bleeding.
- Maximizes OLED pixel shut-off for infinite contrast, lower power consumption, and zero burn-in risk.
- Minimalist typography and crisp monochrome glyph options.

### 5. Magic Remote Quiet Mode Guard
Prevents inadvertent cursor hovering or micro-movements from waking up hidden rows or disrupting ambient clock viewing.

### 6. FitScale for Low-Resolution Displays
Dynamic viewport auto-scaling ensures that 720p and 768p secondary displays render with identical crisp proportions as native 1080p and 4K displays.

### 7. Full Native Russian & English Bilingual Support
Includes 100% complete, professionally written localization for all interfaces, settings menus, help descriptions, error messages, and emergency recovery terminal scripts.

---

## 📺 Hardware in Action

Direct screenshot captured live from an **LG OLED 65M59LA** running webOS 25 with active HDMI signals detected on Nintendo Switch 2 and PlayStation 5:

<p align="center">
  <img src="docs/screenshots/hearthng-tv-real.png" width="90%" alt="Real LG OLED 65M59LA webOS 25 TV Capture" />
  <br>
  <i>Live capture from LG OLED 65M59LA (webOS 25) with active HDMI indicators on Switch 2 and PS5</i>
</p>

---

## 📸 Visual Styles & Customization

HearthNG adapts to your aesthetic preference with rich personalization options:

<table align="center" width="100%">
  <tr>
    <td width="50%" align="center"><b>Minimalist OLED Black</b></td>
    <td width="50%" align="center"><b>Dynamic Wallpaper & Scrim</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/dark-mono.png" width="100%" alt="OLED Black Minimal" /></td>
    <td align="center"><img src="docs/screenshots/en/wallpaper.png" width="100%" alt="Aurora Wallpaper" /></td>
  </tr>
  <tr>
    <td align="center"><i>Pure #000 with monochrome glyphs</i></td>
    <td align="center"><i>25 curated photos, USB slideshow, custom gradients</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Quiet Mode (Clock & Date Only)</b></td>
    <td width="50%" align="center"><b>Recent Apps Task Switcher</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/quiet-mode.png" width="100%" alt="Quiet Mode" /></td>
    <td align="center"><img src="docs/screenshots/en/recents.png" width="100%" alt="Recent Apps" /></td>
  </tr>
  <tr>
    <td align="center"><i>Hides tiles after inactivity to protect OLED panels</i></td>
    <td align="center"><i>Instant access to active applications with "Close All"</i></td>
  </tr>
</table>

---

## 🎛️ Settings & Controls Gallery

All settings are configured directly from your remote control:

<table align="center" width="100%">
  <tr>
    <td width="50%" align="center"><b>Apps & Sources Management</b></td>
    <td width="50%" align="center"><b>Look, Themes & Typography</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/settings-apps.png" width="100%" alt="Settings Apps" /></td>
    <td align="center"><img src="docs/screenshots/en/settings-look.png" width="100%" alt="Settings Look" /></td>
  </tr>
  <tr>
    <td align="center"><i>Reorder, hide, favorite, or rename tiles</i></td>
    <td align="center"><i>Themes, tile shapes, margins, custom fonts</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Clock & Weather Widget</b></td>
    <td width="50%" align="center"><b>System & Root Control</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/settings-widget.png" width="100%" alt="Settings Widget" /></td>
    <td align="center"><img src="docs/screenshots/en/settings-system-expanded.png" width="100%" alt="Settings System" /></td>
  </tr>
  <tr>
    <td align="center"><i>12/24h format, shadow, live local weather</i></td>
    <td align="center"><i>LG Home replacement, update blocker, auto-start</i></td>
  </tr>
</table>

---

## 🧩 Compatibility

HearthNG supports all LG webOS versions from legacy platforms up to latest models:

| Platform | Target TVs | Core Launcher | Replace LG Home | Active HDMI LED | Update Blocker |
|---|---|:---:|:---:|:---:|:---:|
| **webOS 24 / 25+** | LG OLED B4, C4, G4, M4, B5, C5, G5, M5 | :white_check_mark: | :white_check_mark: *(Helper 18-ng8)* | :white_check_mark: | :white_check_mark: |
| **webOS 22 / 23** | LG OLED C2, G2, C3, G3, QNED series | :white_check_mark: | :white_check_mark: | :white_check_mark: | :white_check_mark: |
| **webOS 5.x / 6.x** | LG OLED CX, GX, C1, G1 (2020–2021) | :white_check_mark: | :white_check_mark: | :white_check_mark: | :white_check_mark: |
| **webOS 3.x / 4.x** | Legacy webOS models (Chromium 38/53) | :white_check_mark: *(ES5 polyfill)* | :white_check_mark: *(SAM/bootd)* | :white_check_mark: | :white_check_mark: |

> [!NOTE]
> The table shows what the code supports by design. HearthNG itself has been tested on **one TV only** (LG OLED65M59LA, webOS 25); reports for other models come from the upstream Hearth project, see [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md).

*Note: Core launcher functionality works on all TVs (even unrooted via webOS Developer Mode). System-level hooks (replacing LG Home, blocking updates, power-on app) require root privileges via Homebrew Channel.*

---

## 🚀 Installation

### Method 1: webOS Dev Manager (Recommended GUI)
1. Download the latest `com.hearthng.launcher_<version>_all.ipk` from [Releases](https://github.com/emoorpheus/HearthNG/releases/latest).
2. Open [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) on your PC/Mac.
3. Click **Install**, choose the `.ipk` file, and wait for confirmation.

### Method 2: Command Line (SSH)
On a rooted TV or via Developer Mode:

```bash
# Copy package to TV
scp com.hearthng.launcher_<version>_all.ipk root@<TV_IP>:/tmp/

# SSH into TV and install
ssh root@<TV_IP>
luna-send -w 60000 -i luna://com.webos.appInstallService/dev/install \
  '{"id":"com.ares.defaultName","ipkUrl":"/tmp/com.hearthng.launcher_<version>_all.ipk","subscribe":true}'
```

---

## 🛟 Emergency Recovery (SSH)

If you ever experience issues with home screen replacement or screen freezes, you can immediately restore default TV behavior over SSH:

```bash
# Emergency disable: terminates helper, watchdog, and unfreezes stock LG Home
sh /media/developer/launcher-homehook/stop.sh

# Re-enable HearthNG helper
sh /media/developer/launcher-homehook/stop.sh resume
```

---

## 🎮 The Remote Stops Answering

If the remote stops answering, repair it in small steps. Do the next step only if the one before did not help.

1. **Restart the TV.** Unplug it for 30 seconds, then plug it in again.
2. **Remove start-up links.** Connect to the TV as `root` and type these two lines, one after the other.

```bash
sh /media/developer/launcher-remap/apply.sh off
rm -f /var/lib/webosbrew/init.d/47-launcher-remap /var/lib/webosbrew/init.d/48-launcher-homehook /var/lib/webosbrew/init.d/49-launcher-homekey
```

3. **Only if you also use the Input Hook app:**

```bash
rm -f /var/lib/webosbrew/init.d/inputhook
rm -f /home/root/.config/lginputhook/keybinds.json
```

Then restart the TV again.

---

## 🛠️ Building from Source

```bash
# Clone repository
git clone https://github.com/emoorpheus/HearthNG.git
cd HearthNG

# Install dependencies
npm install

# Run development server with mock environment
npm run dev

# Run the full test suite (see scripts/test-*)
npm test

# Build production bundle and package IPK
npm run build
npm run package
```

Built packages are written to `build/` (launcher) and `build/toast/` (notifications):
- `com.hearthng.launcher_<version>_all.ipk`
- `com.hearthng.toast_<version>_all.ipk`

---

## 📜 Credits & License

- **HearthNG**: emoorpheus.
- **Hearth for WebOS**: [rudra-avatar](https://github.com/rudra-avatar/Hearth) and upstream contributors.
- **Original concept**: Based originally on `partridgeworks/webos-launcher`.
- Distributed under the **MIT License**. See [LICENSE](LICENSE) for complete terms.
