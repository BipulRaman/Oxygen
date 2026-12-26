# Oxygen

Static company website. Plain HTML, CSS and JavaScript, with no build step and no external requests.

- `scene.js` draws the 3D stack, using a trimmed copy of [Three.js](https://threejs.org) (MIT) in `assets/three.min.js`.
- To recolour the site, change the colour values at the top of `styles.css`. The 3D stack uses the same values.
- `assets/stack.webp` is the still image shown when 3D isn't available. Replace it if you change how the stack looks.

Preview it with `python -m http.server 4173`, then open http://localhost:4173. To publish, upload the files to any static host.

## Before going live

- **Company name:** replace `Oxygen` in `index.html`.
- **Email:** replace `hello@example.com` in `index.html`.
- **Phone and city:** replace the placeholders in the contact section of `index.html`.
