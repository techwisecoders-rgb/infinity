// No stylesheet in this project uses Tailwind directives (@tailwind/@apply)
// or needs vendor prefixing — the CSS is hand-written for modern browsers.
// Keeping the empty PostCSS pipeline preserves Next.js CSS minification
// without paying Tailwind's per-file scan cost on every build.
const config = {
  plugins: {},
};

export default config;
