# Sashen Weerabahu — Portfolio v2 (GitHub Pages)

A brand-new design of the portfolio: **bold editorial poster style** (bone paper, black ink, acid-lime highlights, huge condensed type) with animations throughout. Built with plain **HTML, CSS and JavaScript**, with no frameworks, build step or server. It runs on **GitHub Pages for free**, and includes an **admin panel** for uploading work.

**Live address after setup:** `https://YOUR-USERNAME.github.io/sashen-portfolio/`

## Animations included
- Loading screen that counts from 000 to 100 (once per visit)
- Giant name slides up; portrait rises in front of a lime disc with a spinning dashed ring
- Portrait, disc and stickers move with the mouse (3D parallax); the photo turns from black-and-white to colour on hover
- Rotating job titles
- Statement paragraph lights up word by word as you scroll
- Experience cards slide sideways as you scroll down (desktop)
- Count-up numbers, reveal-on-scroll text and images, curtain-style image reveal
- Custom cursor with "View" / "Chat" labels and magnetic buttons (desktop)
- Lime sweep on the brand list, hover zoom on project cards, full-screen project viewer
- Circular-wipe mobile menu, scrolling marquees, live Sri Lanka clock
- Everything calms down automatically for visitors who turn on "reduce motion"

## Put it online (about 10 minutes)
1. Sign in at **github.com** (free account).
2. Click **+ → New repository** → name it **`sashen-portfolio`** → **Public** → **Create repository**.
3. Click **uploading an existing file**. Select **all the files** in this folder (Ctrl + A) and drag them in, or use "choose your files". There are no sub-folders, so every method works (about 20 files). Click **Commit changes**.
4. Go to **Settings → Pages** → *Deploy from a branch* → Branch **main**, folder **/ (root)** → **Save**.
5. After 1–2 minutes, refresh that page. GitHub shows *"Your site is live at …"*.

`.nojekyll` is a hidden file. On Mac press `Cmd + Shift + .` in Finder to see it; on Windows use File Explorer → View → Hidden items. Or create it on GitHub with **Add file → Create new file**, named `.nojekyll`, left empty.

## Admin panel: upload designs, videos and projects

Your site has a private admin page at **`https://YOUR-USERNAME.github.io/sashen-portfolio/admin.html`** (bookmark it; there's no link to it on the site).

### One-time setup: make an access key
1. On GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name: `Portfolio admin`. Expiry: e.g. 90 days (make a new one when it expires).
3. **Repository access → Only select repositories → `sashen-portfolio`**.
4. **Permissions → Repository permissions → Contents → Read and write.** Leave everything else as it is.
5. **Generate token** and copy it into your password manager. GitHub shows it only once.

### Using it
1. Open `admin.html` → enter your GitHub username, the repository name and the key → **Sign in**.
2. **+ New project** → title, category, brand, year, tools, description, optional live link.
3. Drop in images and videos, or paste a YouTube/Vimeo link. The first item is the cover; use ↑ ↓ to reorder.
4. Choose **Published** or **Draft** → **Done**. Add or edit as many projects as you like.
5. Press **Save & publish**. Everything goes to GitHub in one save, and the site updates in about 1–2 minutes.

Deleting a project, or removing an image from one, also deletes those files from GitHub when you save.

### What it does for you
- Large images are resized to 2400 px and converted to WebP, so the site stays fast.
- Videos (MP4/WebM, up to 50 MB) are uploaded as they are, and a cover frame is made automatically. Video covers play silently on the site. For longer videos, use a YouTube or Vimeo link.
- `.mov` files are refused with a hint to export them as MP4 (H.264).
- If the projects were changed somewhere else (on another device, or on GitHub) while you were editing, it stops instead of overwriting.
- Try **"Try the demo first"** on the sign-in page to practise. Nothing is saved.

### Keep it safe
- The key is stored only in your browser: for this tab, or on this device if you tick "Keep me signed in". It is never put in the website's files. Only tick that box on your own device.
- Anyone can open `admin.html`, but without your key it can't change anything.
- If a device is lost or the key leaks: GitHub → Settings → Developer settings → Fine-grained tokens → **Delete**, then make a new one.
- **Drafts** are hidden from the website, but the repository is public, so anyone who browses it on GitHub can still read them. Don't put anything confidential in a draft.
- Your repository and site should stay under about 1 GB. The admin shows how much media you're using.

### Where things are stored
Projects are saved in `projects.json`, and images/videos in an `assets/work/` folder that the admin creates for you. You can still edit them by hand on GitHub if you ever need to.

## Change other text
Everything else (bio, experience, skills, education, contact) is plain text inside `index.html`. Click the pencil icon, find the words, change them and commit.

## Using a domain later
Settings → Pages → Custom domain → enter `www.sashen.lk` and follow GitHub's DNS steps. Then open `404.html` and change `<base href="/sashen-portfolio/">` to `<base href="/">`.

## What a static site can't do
The admin panel covers your work/projects. Other text (bio, experience, skills) is edited in `index.html` on GitHub. The contact form opens the visitor's email app with the message ready to send.

## Files
Everything sits at the top level of the repository. Keep it that way: don't move files into folders.

| File | What it is |
|---|---|
| `index.html` | The whole one-page site |
| `admin.html`, `admin.js`, `admin.css` | Admin panel (upload work, videos, projects) |
| `projects.json` | Your projects (written by the admin panel) |
| `style.css` | All design and animation styles |
| `main.js` | All interactions and animations |
| `*.woff2` | Fonts: Anton, Instrument Sans, IBM Plex Mono (self-hosted, open licence) |
| `portrait.webp`, `icon.svg`, `og.jpg` | Portrait, tab icon, social share image |
| `assets/work/` | Created automatically by the admin for your uploaded images and videos |
| `404.html` | Page-not-found screen |
| `.nojekyll`, `robots.txt` | GitHub and Google settings |
