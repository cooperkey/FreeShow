<p align='center'>
 <a href='https://freeshow.app/'>
  <img src='https://github.com/ChurchApps/FreeShow/assets/17619496/02ac9807-1f47-47fc-b895-b35f857c2b57' width=150 />
 </a>
</p>

<h1 align='center'>
  FreeShow
</h1>

<p align='center'>
  FreeShow is a free software with a user-friendly interface that offers powerful features for creating and editing slideshows. 
</p>

<p align='center'>
  <a href="https://github.com/ChurchApps/freeshow/releases"><img alt="Download" src="https://img.shields.io/github/downloads/ChurchApps/FreeShow/total?style=for-the-badge" /></a>
  &nbsp;
  <a href="https://github.com/ChurchApps/freeshow/blob/main/LICENSE"><img alt="Licence" src="https://img.shields.io/badge/licence-GPL-blue.svg?style=for-the-badge" /></a>
  &nbsp;
  <a href="https://github.com/ChurchApps/FreeShow/"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/ChurchApps/FreeShow?style=for-the-badge" /></a>
</p>
<br />

## Get Started Using FreeShow

[![](https://markdown-videos.vercel.app/youtube/9_1lUNcrU1w)](https://youtu.be/9_1lUNcrU1w)

## Preview

<div style="display: flex;gap: 10px;">
    <img style="width: 49%;" src="https://github.com/ChurchApps/FreeShow/assets/1447203/0e5e832d-9bb8-4c64-98cc-04f0ce3f966e">
    <img style="width: 49%;" src="https://github.com/ChurchApps/FreeShow/assets/1447203/c1d71b2f-d873-4125-9f04-339e234e55f9">
</div>
<div style="display: flex;gap: 10px;margin-top: 10px;">
    <img style="width: 49%;" src="https://github.com/ChurchApps/FreeShow/assets/1447203/39c344fd-5c22-4019-9cae-c6307364d580">
    <img style="width: 49%;" src="https://github.com/ChurchApps/FreeShow/assets/1447203/b1275bfc-e966-4813-962e-a7350ba6a84a">
</div>

## Short description

FreeShow is a free and open-source presentation program that makes it easy to show text on a big screen. It supports stage display, remote control, media, and many other advanced features. It is open-sourced meaning anyone can contribute.

FreeShow exists because the creator found that other similar programs were either expensive or complex to use. He wanted to create a program that is easy to use and affordable for everyone, from small churches to large venues. FreeShow is now used by people all over the world.

## Support Us

The only reason this program is free is because of the generous support from users. If you want to support us to keep this free, please head over to [ChurchApps](https://churchapps.org/partner) or [sponsor us on GitHub](https://github.com/sponsors/ChurchApps/). Thank you so much!

## Join the Community

We have a great community for end-users on [Facebook](https://www.facebook.com/groups/freeshowapp). It's a good way to ask questions, get tips and follow new updates. Come join us!

## Report an issue or request a feature

If you notice a bug, or need a feature. Please create an [issue on GitHub](https://github.com/ChurchApps/freeshow/issues).

## Give feedback

Feedback is welcome! Please [open a discussion here](https://github.com/orgs/ChurchApps/discussions/categories/freeshow) or send a mail to [dev@freeshow.app](mailto:dev@freeshow.app).

## Help translate

Head over to [FreeShow on Transifex](https://app.transifex.com/nettbiter/freeshow/) to request a language.

## Help the development

You are welcome to contribute to the code!

1. Clone the code in this repo
2. Install [Node.js 22 LTS](https://nodejs.org/en/download/) (`>=22.12.0`)
3. Install [Python 3.12](https://www.python.org/downloads/), and the [`setuptools`](https://pypi.org/project/setuptools/) package
4. On Windows, download [Visual Studio Build Tools 2022](https://visualstudio.microsoft.com/downloads/) and install the **"Desktop development with C++"** workload (including the **Windows 10/11 SDK**)
5. On Debian/Ubuntu, install the native build dependencies: `sudo apt-get install build-essential pkg-config libfontconfig1-dev libudev-dev libusb-1.0-0-dev`
6. In the terminal, run: `npm install`
7. To start the app, run: `npm start`

## Build & Install Locally (Windows, macOS, Linux)

These steps compile a local installer/executable without GitHub Actions using `config/building/electron-builder.local.yaml`.

### Prerequisites (All Platforms)

- **Node.js 22 LTS** (`>=22.12.0`). Avoid bleeding-edge Node versions (e.g. Node 26 / npm 12+), which can break native module builds.
- **Python 3.12** with `setuptools` (required by `node-gyp`).
- **Git**: if you do not have GitHub SSH keys configured, rewrite SSH GitHub dependency URLs to HTTPS once:

```bash
git config --global url."https://github.com/".insteadOf "ssh://git@github.com/"
git config --global url."https://github.com/".insteadOf "ssh://github.com/"
```

> **Note (YouTube Lyric Extraction):** Direct lyric extraction from YouTube URLs uses Google Gemini. You can paste a free Gemini API key directly in **New Show → YouTube** (it is saved automatically).

### Windows (x64)

1. Install **Visual Studio 2022 Build Tools** with the **"Desktop development with C++"** workload and **Windows 10/11 SDK**.
2. Open PowerShell in the cloned repo (use `npm.cmd` if PowerShell execution policy blocks `npm.ps1`):

```powershell
npm.cmd ci
# If using npm 12+, run instead: npm.cmd ci --allow-git=all
npm.cmd run release:local
```

3. **If `grandiose` fails with `Cannot open include file: 'Processing.NDI.Lib.h'`**, download its NDI headers/libs and rebuild native deps:

```powershell
cd node_modules\grandiose
node ndi.js
cd ..\..
npx.cmd electron-builder install-app-deps
npm.cmd run release:local
```

4. Run the generated `.exe` installer in `dist/`.

### macOS (Intel `x64` & Apple Silicon `arm64`)

1. Install Xcode Command Line Tools:

```bash
xcode-select --install
```

2. Install dependencies, build, and package for your Mac's architecture:

```bash
npm ci
npm install --no-save dmg-license
npm run build

# Intel Mac (x64):
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --config config/building/electron-builder.local.yaml --mac --x64 --publish never && node scripts/cleanBuilds.js

# Apple Silicon Mac (arm64):
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --config config/building/electron-builder.local.yaml --mac --arm64 --publish never && node scripts/cleanBuilds.js
```

3. Open the `.dmg` in `dist/` matching your CPU (`-x64.dmg` for Intel, `-arm64.dmg` for Apple Silicon — launching the wrong architecture fails with error `-10661`) and drag `FreeShow.app` into `/Applications`.
4. If macOS Gatekeeper warns about the unsigned local build, clear the quarantine attribute:

```bash
xattr -cr /Applications/FreeShow.app
```

### Linux (x64 / arm64)

1. Install native build dependencies (Debian/Ubuntu):

```bash
sudo apt-get update
sudo apt-get install build-essential pkg-config libfontconfig1-dev libudev-dev libusb-1.0-0-dev
```

2. Install dependencies and build:

```bash
npm ci
npm run release:local
```

3. Install or run the package from `dist/`:

```bash
# AppImage
chmod +x dist/FreeShow-*.AppImage
./dist/FreeShow-*.AppImage

# Or Debian/Ubuntu .deb
sudo apt install ./dist/FreeShow-*.deb
```

## Join us on Slack

If you would like to get involved contributing in any way, head over to our [Slack Channel](https://join.slack.com/t/livechurchsolutions/shared_invite/zt-i88etpo5-ZZhYsQwQLVclW12DKtVflg) and introduce yourself. We'd love to hear from you.
