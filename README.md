# Bible PDF Reader

Modern, responsive Bible PDF reader with a sliding sidebar, swipe navigation, and screenshot mode.

## Quick Start

1. Place your Bible PDF at `assets/bible.pdf` (create the `assets` folder if needed).
2. Serve the folder with any static server (examples below).
3. Open `http://localhost:8000` (or your server port) in a browser.

### Serve locally (examples)

```bash
python3 -m http.server 8000
# or
npx serve -l 8000
```

## Features

- Responsive PDF rendering with automatic fit-to-screen scaling
- Sliding sidebar to pick Book and Chapter, with dynamic chapter list
- Go-to-page mapping with an overridable book start-page map
- Swipe left/right to navigate pages (disabled while sidebar is open)
- Toolbar with circular menu button and Screenshot Mode toggle
- Screenshot Mode: drag to select, preview modal with Save/Copy/Cancel
- Smooth animations, overlay focus, and graceful error handling

## Configure Book/Page Mapping

The default mapping assumes 1 chapter per page in canonical order. To align with your PDF, edit `START_PAGE_BY_BOOK` in `books.js` with actual starting pages, for example:

```js
const START_PAGE_BY_BOOK = {
  'Genesis': 3,
  'Exodus': 91,
  // ...
};
```

The app will clamp the computed page to the PDF's length to avoid errors.

## Troubleshooting

- "Could not load PDF": Ensure `assets/bible.pdf` exists and is readable by the browser.
- Blank viewer: Check the browser console for errors (CORS, path).
- Copy screenshot fails: Some browsers require HTTPS or user gesture permissions.

## License

MIT

# new