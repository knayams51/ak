# Google Drive → GitHub Word Blog Bridge Setup

This one-time setup connects your Google Drive inbox (`AK_Blog_Inbox`) to `knayams51/ak` (`site/input/word_blogs/`) so dropping a `.docx` file into Drive automatically publishes it as an **Author's Blog** post on the live archive.

---

## 1. Confirm Google Drive Folders

Your Drive inbox folder ID is **already pre-configured** in [`scripts/drive-blog-bridge.gs`](./drive-blog-bridge.gs) (`DEFAULT_INBOX_FOLDER_ID = '1-EVHBgqlvAzvowrcU8Gvmq0ZIgdAPLVM'`):
- **`AK_Blog_Inbox`** (`https://drive.google.com/drive/u/1/folders/1-EVHBgqlvAzvowrcU8Gvmq0ZIgdAPLVM`) — where you drop new `.docx` drafts.
- **`AK_Blog_Published`** (sibling folder inside `AK_Blog/`, or a `Published/` subfolder inside `AK_Blog_Inbox`) — where uploaded `.docx` files are moved automatically after being pushed to GitHub.

*(Optional: If you ever change folders, you can override them by setting `INBOX_FOLDER_ID` and `PUBLISHED_FOLDER_ID` in Script Properties.)*

---

## 2. Create a Fine-Grained GitHub Personal Access Token (PAT)

1. Go to **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Set:
   - **Token name**: `ak-drive-blog-bridge`
   - **Expiration**: 1 year (or custom)
   - **Repository access**: **Only select repositories** → select `knayams51/ak`
   - **Repository permissions**:
     - **Contents**: `Read and write`
     - *(Metadata is automatically included as Read-only)*
3. Click **Generate token** and copy the token (`github_pat_...`).

---

## 3. Create the Google Apps Script Project

1. Open [script.google.com/u/1/](https://script.google.com/u/1/) *(make sure you are signed in to the exact Google account that owns `AK_Blog_Inbox` — `/u/1/`)* and click **New project**.
2. Rename the project to **`AK Blog Drive Bridge`**.
3. Replace the default contents of `Code.gs` with the full contents of [`scripts/drive-blog-bridge.gs`](./drive-blog-bridge.gs).
4. Click **Save** (`Ctrl+S`).

---

## 4. Add `GITHUB_TOKEN` to Script Properties

1. In the left sidebar of Apps Script, click **Project Settings** (gear icon).
2. Scroll down to **Script Properties** and click **Add script property**.
3. Enter:
   - **Property**: `GITHUB_TOKEN`
   - **Value**: *paste your fine-grained GitHub PAT*
4. Click **Save script properties**.

---

## 5. Authorize & Verify Configuration

1. Return to the **Editor** (`</>` icon).
2. In the function dropdown at the top, select **`testConfiguration`** and click **Run**.
3. Google will prompt you to review permissions (Google Drive access + External Service `UrlFetchApp`). Click **Allow**.
4. Confirm the execution log prints:
   - `Inbox Folder: AK_Blog_Inbox (...)`
   - `Published Folder: AK_Blog_Published (...)`
   - `GitHub repository access verified: knayams51/ak`

---

## 6. Enable the 10-Minute Automatic Trigger

1. In the function dropdown at the top, select **`installTrigger`** and click **Run**.
2. Open **Triggers** (alarm clock icon in the left sidebar) and confirm `syncWordBlogsToGitHub` is listed as **Time-driven → Minutes timer → Every 10 minutes**.

---

## Publishing Workflow Going Forward

1. Drop any `.docx` blog draft (see [`site/input/word_blogs/README.md`](../site/input/word_blogs/README.md) for formatting) into **`AK_Blog_Inbox`**.
2. Within 10 minutes — or **immediately** for a live test by selecting **`syncWordBlogsToGitHub`** and clicking **Run** in the Apps Script editor — the bridge commits the `.docx` to `site/input/word_blogs/` on `knayams51/ak` and moves the Drive file into **`AK_Blog_Published`**.
3. GitHub Actions (`.github/workflows/ingest-word-blogs.yml`) automatically ingests the `.docx`, extracts embedded images, runs `validate-site.js` & `astro build`, and pushes the updated archive to `main`, triggering Cloudflare Pages deployment.
