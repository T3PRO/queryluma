# QueryLuma

QueryLuma is a Linux desktop SQL workbench for learning and exploring databases. Build
queries by dragging SQL blocks, switch to an editor, and practice with missions and
built-in datasets. You can also open a SQLite file, import CSV data or a SQL script, or
connect to PostgreSQL or MySQL.

## Download and run

Download `QueryLuma.AppImage` for Linux x86-64 from the
[latest release](https://github.com/T3PRO/queryluma/releases/latest). From the download folder:

```sh
chmod +x QueryLuma.AppImage
./QueryLuma.AppImage
```

If FUSE is unavailable, run `./QueryLuma.AppImage --appimage-extract-and-run`.
To verify a download, put `SHA256SUMS.txt` in the same folder and run
`sha256sum --check SHA256SUMS.txt`.

Start with a built-in dataset and open a mission to learn the query builder. Built-in datasets
run locally. For remote databases, use an account with only the permissions you need and
enable TLS for servers that support it. TLS uses certificate verification. Safe mode is
enabled by default in the connection dialog, and saved connections exclude passwords.

## Build and test

Install [Node.js 24](https://nodejs.org/) and Git on a Linux x86-64 desktop.

```sh
git clone https://github.com/T3PRO/queryluma.git
cd queryluma
npm ci
npm test
npm start
```

Build a portable package with `npm run dist:appimage`. The result is
`dist/QueryLuma.AppImage`. To install just for your user and add an app menu entry,
run `npm run dist -- --publish never`, then `./install.sh`.

The app source is available without an open-source license. Bundled dependencies keep
their own license notices.
