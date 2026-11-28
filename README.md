# FITORA

FITORA is a clothing store website and store-management app. Customers can browse clothing, search and filter products, save favourites, manage an account, place and track orders, request returns, and use a virtual fitting room. Store administrators and staff use separate workspaces to manage products, stock, orders, promotions, reviews, customer support, and day-to-day tasks.

This repository contains the application source code. It is designed to run locally for development and demonstration. It does not include a live payment gateway, courier connection, or built-in email provider.

## What you need

- A computer running Windows, macOS, or Linux.
- **Node.js 22.17 or newer.** Install the current Node.js LTS release from [nodejs.org](https://nodejs.org/). npm is included with Node.js.
- Git, if you plan to clone the project from a Git repository. You can also download and extract the project files.
- An internet connection to install the packages. OpenAI access is only needed for live AI fitting-room image generation.

No separate SQLite server, Python installation, or global Next.js installation is needed. The app uses a local SQLite database file. `npm ci` installs all application and development packages listed in `package-lock.json`.

## Install and run for the first time

### 1. Open the project folder

If you have a Git repository URL, clone it and enter its folder:

```sh
git clone <repository-url>
cd <project-folder>
```

If you received the project as a ZIP file, extract it, then open a terminal in the extracted `fitora-web` project folder. The folder should contain `package.json` and `package-lock.json`.

### 2. Check Node.js and npm

Run:

```sh
node --version
npm --version
```

The Node.js version must be 22.17 or newer. If `node` or `npm` is not recognised, install Node.js and reopen the terminal.

### 3. Install project packages

```sh
npm ci
```

This installs the packages from the lockfile, including Next.js, React, TypeScript, Tailwind CSS, SQLite, image processing, and the AI SDK. You do not need to install each package separately. If you intentionally change dependencies later, use `npm install` and commit the updated lockfile with the change.

### 4. Create your local settings file

Copy `.env.example` to `.env.local` in the project root. Edit `.env.local` with a text editor and set an email address and a strong, unique administrator password of at least 14 characters:

```dotenv
FITORA_ADMIN_EMAIL=admin@example.com
FITORA_ADMIN_PASSWORD=use-a-unique-password-with-at-least-14-characters
```

On Windows PowerShell, copy the example with:

```powershell
Copy-Item .env.example .env.local
```

On macOS or Linux, use:

```sh
cp .env.example .env.local
```

Keep `.env.local` private. It is excluded from Git. Do not paste real passwords or API keys into source files or commit them to the repository.

### 5. Create the first administrator

Run:

```sh
npm run store:admin
```

The app creates the first **Super Admin** using the email and password in `.env.local`. You can run this command before starting the website. If the account already exists, the command leaves it unchanged. Sign in with it at `/login`; administrators are taken to `/admin`.

After creating the account, remove the password value from `.env.local` and keep it in a password manager. The account itself is stored in the local database.

### 6. Start the development website

```sh
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) in a browser. Leave the terminal open while using the site. Press `Ctrl+C` in that terminal to stop the development server.

The first start creates the SQLite database, prepares its tables, and adds the bundled catalogue data. The default database is `data/fitora.sqlite`; private uploads and generated fitting-room images are stored under `data/media`. These files are local application data and are excluded from Git.

If port 3000 is already in use, start on another port:

```sh
npm run dev -- --port 3001
```

Then open [http://127.0.0.1:3001](http://127.0.0.1:3001).

## First steps in the app

- **Store administrator:** sign in with the account you created. Use `/admin` to manage the store and create staff accounts under Staff access.
- **Staff:** sign in at `/login`. Staff accounts are created by an administrator and use `/staff` for the tools allowed by their role.
- **Customer:** create an account at `/register`, then browse products at `/shop` and place an order through checkout.
- **Customer reviews:** a signed-in customer can review an eligible delivered purchase. Reviews are moderated by store staff before they appear publicly.
- **Database:** application data is saved locally. Back up both `data/fitora.sqlite` and `data/media` before moving the project or making significant changes.

## Optional configuration

The basic website, catalogue, account registration, store management, and local database work without external API credentials. The following features require extra setup.

### Virtual fitting room image generation

For live AI-generated fitting previews, add a valid server-side OpenAI API key to `.env.local`:

```dotenv
OPENAI_API_KEY=your-api-key
OPENAI_IMAGE_MODEL=gpt-image-2.6-sunburst
```

Keep this key private. Requests to generate images can incur provider charges. Without a key, live generation is unavailable. FITORA does not store card details or use a real payment gateway.

### Automatic clothing masking model

The app can use a local Transformers.js clothing-segmentation model. To download the model files into `data/models/segformer-clothes`, run:

```sh
npm run mask:setup
```

This is optional and needs an internet connection. To use a model already stored in a different location, set `FITORA_SEGMENTATION_MODEL` in `.env.local` to its absolute directory path.

### Local password-reset preview

Email delivery is not configured by default. To test password recovery during local development, add this to `.env.local` and restart the server:

```dotenv
FITORA_DEV_RESET_PREVIEW=1
```

The recovery form will show a development reset link that you can open locally. This preview is disabled in production. A deployed store needs a trusted email-delivery endpoint, a public site URL, and a secret for that endpoint; configure `FITORA_RESET_DELIVERY_URL`, `FITORA_PUBLIC_ORIGIN`, and `FITORA_RESET_DELIVERY_SECRET` on the server. Do not enable the development preview in production.

### Bank-transfer instructions

To show store-specific bank-transfer instructions at checkout, set `FITORA_BANK_TRANSFER_INSTRUCTIONS` in `.env.local`. Bank transfers are recorded and manually verified by staff; no bank or payment service is connected.

## Where data is stored

- `data/fitora.sqlite` — products, customer and staff accounts, orders, inventory, reviews, support records, settings, and other application data.
- `data/media/` — private uploaded files and generated media.
- `.env.local` — local credentials and optional configuration. Never commit it.

To keep a store's data, back up the **whole `data` directory** while the application is stopped. To start with a fresh local database, stop the app and move or remove `data`; this permanently removes the local accounts, orders, and other records stored there. Do not do this if you need the data.

You can store data elsewhere by setting `FITORA_DATA_DIR` to an absolute writable directory. Use the same setting both when creating the administrator and whenever you run the app, or the app will use a different database. For example, in PowerShell:

```powershell
$env:FITORA_DATA_DIR = 'C:\fitora-data'
npm run store:admin
npm run dev
```

On macOS or Linux, set the variable in the same terminal before creating the administrator and starting the app:

```sh
export FITORA_DATA_DIR="$HOME/fitora-data"
npm run store:admin
npm run dev
```

## Common commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the local development website. |
| `npm run store:admin` | Creates the first Super Admin from `.env.local`, if it does not already exist. |
| `npm run db:seed` | Initializes the local database and adds bundled catalogue entries that have matching product images. Normal app startup does this automatically. |
| `npm run typecheck` | Checks TypeScript types. |
| `npm run lint` | Checks source files for lint issues. |
| `npm test` | Runs the automated application tests. |
| `npm run build` | Creates a production build. |
| `npm start` | Serves a production build locally; run `npm run build` first. |
| `npm run mask:setup` | Downloads optional local clothing-segmentation model files. |

## Technology and package overview

- **Next.js App Router** serves the website and its server-side API routes.
- **React** builds the interactive customer and staff interfaces.
- **TypeScript** checks application code.
- **Tailwind CSS 4** and the project stylesheet provide styling.
- **better-sqlite3** stores application data in a local SQLite database.
- **Sharp** handles image processing.
- **OpenAI Node SDK** enables optional AI fitting-room generation.
- **Transformers.js** supports optional local clothing segmentation.
- **Lucide React** provides interface icons; **color-name** supports colour-name lookup.

All required packages are already declared in `package.json` and installed with `npm ci`.

## Troubleshooting

### `node` or `npm` is not recognised

Install Node.js 22.17 or newer, close and reopen your terminal, and retry `node --version` and `npm --version`.

### Package installation fails on Windows

First install the current Node.js LTS release and retry `npm ci` from a new terminal. If npm reports that it must compile `better-sqlite3` and cannot find a C++ compiler, install Visual Studio Build Tools with the **Desktop development with C++** workload, then reopen the terminal and run `npm ci` again.

### Port 3000 is busy

Use `npm run dev -- --port 3001` and open `http://127.0.0.1:3001`.

### The administrator account was not created

Check that `.env.local` is in the project root, both `FITORA_ADMIN_EMAIL` and `FITORA_ADMIN_PASSWORD` have values, and the password has at least 14 characters. Then rerun `npm run store:admin`.

### Product images are missing

The bundled products use image files in `public/src`. Keep those files in place. For new products, upload images through the admin product editor.

### Password recovery reports that delivery is not configured

For local testing, set `FITORA_DEV_RESET_PREVIEW=1` in `.env.local` and restart the development server. Production must have a trusted reset-email delivery service configured.

### AI fitting is unavailable

Check that `OPENAI_API_KEY` is set in `.env.local` and restart the server. Confirm that your OpenAI account and selected image model are available to your key. No live AI request is required to install or run the rest of FITORA.

## Contributing and project notes

Before submitting a code change, run:

```sh
npm run typecheck
npm run lint
npm test
```

FITORA is a development prototype. Cash on delivery and manual bank-transfer verification are supported, but no card payments or real refunds are processed by the app. Courier handling is manual and there is no email provider configured by default. AI fitting results are previews and should not be treated as guaranteed garment fit or measurements.
