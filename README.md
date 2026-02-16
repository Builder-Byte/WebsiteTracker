# Browse Tracker 🕵️‍♂️

A modern, privacy-focused Chrome Extension to track your daily web browsing habits. Visualize your productivity, see where your time goes, and analyze your digital footprint with a beautiful dark-themed dashboard.

![Browse Tracker Screenshot](https://raw.githubusercontent.com/placeholder-image.png)

## ✨ Features

- **Privacy First:** All data is stored locally in your browser (IndexedDB). No data is ever sent to external servers.
- **Real-time Tracking:** Accurately tracks active tab time. Smart idle detection pauses tracking when you're away or inactive (excluding audio/video playback).
- **Beautiful Dashboard:** A full-page analytics dashboard with:
  - Daily, Weekly, and Monthly overviews.
  - Interactive charts and hourly breakdowns.
  - "Top Sites" ranking with favicons.
  - Detailed timeline view of every visit.
- **Modern UI:** Sleek dark mode design (`Zinc-950` & `Violet-500`) with smooth animations and glassmorphism effects.
- **Data Management:** Easy export/import functionality to backup your history or clear data completely.

## 🚀 Installation

1. **Clone or Download** this repository.
   ```bash
   git clone https://github.com/yourusername/website_tracker.git
   ```
2. Open **Chrome** and navigate to `chrome://extensions/`.
3. Toggle **Developer mode** in the top right corner.
4. Click **Load unpacked**.
5. Select the folder where you downloaded this project (`website_tracker`).

## 🛠️ Tech Stack

- **Manifest V3:** Compliant with the latest Chrome Extension standards.
- **Vanilla JavaScript:** No heavy frameworks, ensuring lightweight performance.
- **IndexedDB:** Robust local database for long-term storage of browsing history.
- **CSS Variables:** Easy theming and consistent design system.
- **Inter Font:** Clean, modern typography.

## 📂 Project Structure

- `manifest.json` - Extension configuration and permissions.
- `background.js` - Core logic for tracking tabs, idle detection, and database management.
- `popup.html/css/js` - The quick-view menu when you click the extension icon.
- `dashboard.html/css/js` - The full-page analytics application.
- `db.js` - IndexedDB wrapper (inlined in background for service worker compatibility).

## 🤝 Contributing

Feel free to open issues or submit pull requests if you have ideas for improvements!

1. Fork the repository.
2. Create your feature branch (`git checkout -b feature/AmazingFeature`).
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`).
4. Push to the branch (`git push origin feature/AmazingFeature`).
5. Open a Pull Request.

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.
