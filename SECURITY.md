# Security notes

## Local access by default

`server.py` listens only on `127.0.0.1`, so other devices cannot connect by
default. Do not change the binding or expose it through port forwarding as-is:
the application does not provide user authentication. For remote use, put it
behind an authenticated HTTPS reverse proxy and restrict network access.

The static server hides backend source/configuration files and disables
directory listings. The browser still has to download the HTML, CSS, JavaScript,
and public data needed to run the application. Those client-side resources and
their request URLs can be inspected with browser developer tools; obfuscation
does not make them secret. Keep credentials and other sensitive values on the
server, not in frontend files.
