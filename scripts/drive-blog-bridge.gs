/**
 * Google Apps Script: Drive-to-GitHub Word (.docx) Blog Drop Bridge
 * Repository: knayams51/ak
 * Target Path: site/input/word_blogs/
 *
 * Watches Google Drive folder `AK_Blog_Inbox` on a 10-minute time-driven trigger,
 * pushes new `.docx` drafts to GitHub via the Contents API, and moves uploaded
 * files to `AK_Blog_Published` (sibling under `AK_Blog`) or a `Published/`
 * subfolder inside `AK_Blog_Inbox` so each file is pushed exactly once.
 */

var CONFIG = {
  GITHUB_OWNER: 'knayams51',
  GITHUB_REPO: 'ak',
  GITHUB_BRANCH: 'main',
  TARGET_DIR: 'site/input/word_blogs',
  DEFAULT_INBOX_FOLDER_ID: '1-EVHBgqlvAzvowrcU8Gvmq0ZIgdAPLVM',
  INBOX_FOLDER_NAME: 'AK_Blog_Inbox',
  SIBLING_PUBLISHED_FOLDER_NAME: 'AK_Blog_Published',
  SUBFOLDER_PUBLISHED_NAME: 'Published',
  DOCX_MIME: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

/**
 * Main polling entrypoint triggered every 10 minutes.
 */
function syncWordBlogsToGitHub() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('GITHUB_TOKEN');
  if (!token) {
    throw new Error('Missing Script Property GITHUB_TOKEN. Add your fine-grained GitHub PAT in Project Settings -> Script Properties.');
  }

  var inboxFolder = resolveInboxFolder(props);
  var publishedFolder = resolvePublishedFolder(props, inboxFolder);

  var files = inboxFolder.getFiles();
  var processedCount = 0;
  var failedCount = 0;

  while (files.hasNext()) {
    var file = files.next();
    var originalName = file.getName();

    // Skip Word temp lock files or non-.docx files
    if (originalName.indexOf('~$') === 0) continue;
    if (!isDocxFile(file)) {
      Logger.log('Skipping non-.docx file: ' + originalName);
      continue;
    }

    var safeFilename = sanitizeFilename(originalName);
    var repoPath = CONFIG.TARGET_DIR + '/' + safeFilename;

    try {
      var blob = file.getBlob();
      var base64Content = Utilities.base64Encode(blob.getBytes());

      // Check if file already exists in inbox on GitHub so we avoid 422 SHA errors
      var existingSha = getExistingFileSha(repoPath, token);
      if (existingSha) {
        var timestamp = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd_HHmmss');
        safeFilename = safeFilename.replace(/\.docx$/i, '_' + timestamp + '.docx');
        repoPath = CONFIG.TARGET_DIR + '/' + safeFilename;
      }

      uploadToGitHub(repoPath, base64Content, safeFilename, token);
      file.moveTo(publishedFolder);
      processedCount++;
      Logger.log('Uploaded and moved to Published: ' + originalName + ' -> ' + repoPath);
    } catch (err) {
      failedCount++;
      Logger.log('ERROR uploading ' + originalName + ': ' + err.message);
    }
  }

  Logger.log('Sync finished. Uploaded: ' + processedCount + ', Failed: ' + failedCount);
}

/**
 * Installs a 10-minute time-driven trigger for syncWordBlogsToGitHub().
 * Run this function ONCE from the Apps Script editor.
 */
function installTrigger() {
  removeTriggers();
  ScriptApp.newTrigger('syncWordBlogsToGitHub')
    .timeBased()
    .everyMinutes(10)
    .create();
  Logger.log('Installed 10-minute time-driven trigger for syncWordBlogsToGitHub.');
}

/**
 * Removes existing triggers for syncWordBlogsToGitHub() to prevent duplicates.
 */
function removeTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'syncWordBlogsToGitHub') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

/**
 * One-time diagnostic check for Script Properties, Drive folders, and GitHub API access.
 */
function testConfiguration() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('GITHUB_TOKEN');
  if (!token) {
    throw new Error('GITHUB_TOKEN is not set in Script Properties.');
  }

  var inbox = resolveInboxFolder(props);
  var published = resolvePublishedFolder(props, inbox);
  Logger.log('Inbox Folder: ' + inbox.getName() + ' (ID: ' + inbox.getId() + ')');
  Logger.log('Published Folder: ' + published.getName() + ' (ID: ' + published.getId() + ')');

  var url = 'https://api.github.com/repos/' + CONFIG.GITHUB_OWNER + '/' + CONFIG.GITHUB_REPO;
  var resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: buildGitHubHeaders(token),
    muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  if (code !== 200) {
    throw new Error('GitHub API check failed (HTTP ' + code + '): ' + resp.getContentText());
  }
  Logger.log('GitHub repository access verified: ' + CONFIG.GITHUB_OWNER + '/' + CONFIG.GITHUB_REPO);
}

function resolveInboxFolder(props) {
  var folderId = (props.getProperty('INBOX_FOLDER_ID') || CONFIG.DEFAULT_INBOX_FOLDER_ID || '').trim();
  if (folderId) {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (err) {
      Logger.log('Could not open inbox folder by ID "' + folderId + '": ' + err.message + '. Falling back to name lookup.');
    }
  }
  var iter = DriveApp.getFoldersByName(CONFIG.INBOX_FOLDER_NAME);
  if (!iter.hasNext()) {
    throw new Error('Drive folder "' + CONFIG.INBOX_FOLDER_NAME + '" not found. Verify access to folder ID "' + CONFIG.DEFAULT_INBOX_FOLDER_ID + '" or set INBOX_FOLDER_ID.');
  }
  return iter.next();
}

function resolvePublishedFolder(props, inboxFolder) {
  var explicitId = props.getProperty('PUBLISHED_FOLDER_ID');
  if (explicitId) {
    return DriveApp.getFolderById(explicitId.trim());
  }

  // 1. Prefer sibling `AK_Blog_Published` in the same parent folder (e.g. `AK_Blog/`)
  var parents = inboxFolder.getParents();
  if (parents.hasNext()) {
    var parent = parents.next();
    var siblingIter = parent.getFoldersByName(CONFIG.SIBLING_PUBLISHED_FOLDER_NAME);
    if (siblingIter.hasNext()) {
      return siblingIter.next();
    }
    var parentSubIter = parent.getFoldersByName(CONFIG.SUBFOLDER_PUBLISHED_NAME);
    if (parentSubIter.hasNext()) {
      return parentSubIter.next();
    }
  }

  // 2. Fallback to `Published/` subfolder directly inside `AK_Blog_Inbox`
  var subIter = inboxFolder.getFoldersByName(CONFIG.SUBFOLDER_PUBLISHED_NAME);
  if (subIter.hasNext()) {
    return subIter.next();
  }

  return inboxFolder.createFolder(CONFIG.SUBFOLDER_PUBLISHED_NAME);
}

function isDocxFile(file) {
  var name = file.getName().toLowerCase();
  var mime = file.getMimeType();
  return name.slice(-5) === '.docx' || mime === CONFIG.DOCX_MIME;
}

function sanitizeFilename(name) {
  var stem = name.replace(/\.docx$/i, '').trim();
  stem = stem
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!stem) {
    stem = 'blog-draft-' + new Date().getTime();
  }
  return stem + '.docx';
}

function buildGitHubHeaders(token) {
  return {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'ak-drive-blog-bridge'
  };
}

function getExistingFileSha(repoPath, token) {
  var url =
    'https://api.github.com/repos/' +
    CONFIG.GITHUB_OWNER + '/' + CONFIG.GITHUB_REPO +
    '/contents/' + encodePathSegments(repoPath) +
    '?ref=' + encodeURIComponent(CONFIG.GITHUB_BRANCH);

  var resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: buildGitHubHeaders(token),
    muteHttpExceptions: true
  });

  if (resp.getResponseCode() === 200) {
    var data = JSON.parse(resp.getContentText());
    return data.sha || null;
  }
  return null;
}

function uploadToGitHub(repoPath, base64Content, filename, token) {
  var url =
    'https://api.github.com/repos/' +
    CONFIG.GITHUB_OWNER + '/' + CONFIG.GITHUB_REPO +
    '/contents/' + encodePathSegments(repoPath);

  var payload = {
    message: 'feat(blog): upload Word draft "' + filename + '" from Google Drive',
    content: base64Content,
    branch: CONFIG.GITHUB_BRANCH
  };

  var resp = UrlFetchApp.fetch(url, {
    method: 'put',
    contentType: 'application/json',
    headers: buildGitHubHeaders(token),
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  var code = resp.getResponseCode();
  if (code !== 200 && code !== 201) {
    throw new Error('GitHub Contents API returned HTTP ' + code + ': ' + resp.getContentText());
  }
}

function encodePathSegments(repoPath) {
  return repoPath.split('/').map(function (seg) {
    return encodeURIComponent(seg);
  }).join('/');
}
