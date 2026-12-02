# Medusa installed web application

This is an online-only installable web app, not a bootable operating system, native endpoint agent or independent threat-monitoring engine.

After deploying this candidate on the approved HTTPS domain, use the browser's Install app or Add to Home Screen menu. Current Chromium desktop/Android and Safari support varies by platform/version. Sign-in remains on the existing customer identity flow. There is no service worker, offline evidence cache, privileged permission, or new operational action. The canonical private HTML is unchanged.

Local verification: from web/, run `node build.mjs && node --test *.test.mjs` using Node 22. Before release verify manifest and icon responses, browser installation on desktop/Android/iOS, sign-up/sign-in/logout, tenant isolation, unauthenticated API denial, and the live custom domain. SVG icons are provisional; verify actual browser acceptance and replace with approved raster artwork if needed. Google OAuth must be configured independently.

Do not deploy or merge solely on the basis of this source change.
