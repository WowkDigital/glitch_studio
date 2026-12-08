# GLITCH//STUDIO v2

Advanced client-side glitch art studio for images and animations. Create stunning chromatic aberrations, pixel sorts, and data corruption effects directly in your browser.

[![Open in Browser](https://img.shields.io/badge/LIVE_DEMO-Open_Studio-00fff9?style=for-the-badge&logo=googlechrome&logoColor=black)](https://wowkdigital.github.io/glitch_studio/)

## 🚀 Overview
**GLITCH//STUDIO** is a powerful tool designed for artists, designers, and net-punks. It allows for complex layering of digital artifacts and glitches, with real-time preview and multi-format export capability.

## ✨ Features
- **Effects Library**: RGB Split, Scanlines, Pixel Sorting, Data Corruption, Neon Burn, VHS Tape, Hologram, and more.
- **Animation Suite**: Create animated glitches with adjustable FPS and loop modes.
- **Multi-Format Export**: 
  - Static: PNG, JPEG, WEBP.
  - Animated: MP4, WebM, GIF, or one ZIP containing the PNG frames.
- **100% Client-Side**: No image data is ever uploaded to a server. Everything happens in your browser.
- **Premium Aesthetics**: Dark mode, cyberpunk UI with responsive controls.

## 🛠️ Usage
1. **Upload**: Drag & drop or click to upload your image.
2. **Apply Effects**: Click on effects in the library to add them to your processing chain.
3. **Customize**: Adjust parameters for each effect in the chain.
4. **Animate**: Hit the ⟳ ANIMATE button to see it in motion.
5. **Export**: Choose a resolution, then save an image or animation. The resolution applies to both. The 480p–1440p choices fit the image into the corresponding video dimensions in landscape or portrait orientation, preserve its aspect ratio, and keep smaller sources at their original size.

| Animation preset | Format | Resolution | FPS | Length | File limit |
| --- | --- | --- | ---: | ---: | ---: |
| Quick Chat | MP4 | 480p | 15 | 4 s | 5 MB |
| Chat HD | MP4 | 720p | 24 | 6 s | 9 MB |
| Chat Full HD | MP4 | 1080p | 30 | 8 s | 18 MB |

The chat presets use H.264 and set the export FPS independently of the preview. You can adjust the resolution, FPS, and length while keeping the preset's file limit. The export shows the finished file size and retries at a lower bitrate if the first encode exceeds the limit.

MP4 and WebM export require a browser with WebCodecs and a compatible encoder. The export checks the selected resolution and frame rate, then uses a smaller resolution if required by the encoder. GIF exports above 50 FPS are sampled at 50 FPS to preserve the selected duration in browsers.

## 🌐 Live Version
You can access the hosted version here: 
[**https://wowkdigital.github.io/glitch_studio/**](https://wowkdigital.github.io/glitch_studio/)

---
© [WowkDigital](https://github.com/WowkDigital) · Wrocław
