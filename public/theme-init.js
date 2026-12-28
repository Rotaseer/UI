// Applies the saved theme before the first render, so a dark choice never flashes light.
// A file and not an inline script, because the server CSP allows only script-src 'self'.
// Same rules as src/theme.ts.
(function () {
  try {
    var value = window.localStorage.getItem("rotaseer.theme");
    if (value === "light" || value === "dark") document.documentElement.setAttribute("data-theme", value);
  } catch (error) { /* storage off: follow the system */ }
})();
