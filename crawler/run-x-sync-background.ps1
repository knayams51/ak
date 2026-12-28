# run-x-sync-background.ps1
# Arun Kumar Living Archive - Automated Background X Broadsheet Harvester

$ProjectDir = if ($PSScriptRoot) { (Resolve-Path (Join-Path $PSScriptRoot "..")).Path } else { "c:\Users\Mayank Shekhar\Documents\Website_repos\Arun_Kumar" }
Set-Location -Path $ProjectDir

try {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    $OutputEncoding = [System.Text.Encoding]::UTF8
} catch {}

$LogDir = Join-Path $ProjectDir "reports"
if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}
$LogFile = Join-Path $LogDir "local_x_sync.log"
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Append-LogLine {
    param([string]$Line)
    try {
        $fs = [System.IO.File]::Open($LogFile, [System.IO.FileMode]::Append, [System.IO.FileAccess]::Write, [System.IO.FileShare]::ReadWrite)
        try {
            $sw = New-Object System.IO.StreamWriter($fs, $Utf8NoBom)
            try {
                $sw.WriteLine($Line)
            } finally {
                $sw.Dispose()
            }
        } finally {
            $fs.Dispose()
        }
    } catch {
        # Never crash sync/skip exit paths if another process holds an exclusive lock on the log file
    }
}

function Write-Log {
    param([string]$Message)
    $Entry = "[$((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))] $Message"
    Append-LogLine $Entry
}

function Invoke-LoggedCommand {
    param([scriptblock]$Command)
    $prevEAP = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $global:LASTEXITCODE = 0
    try {
        & $Command 2>&1 | ForEach-Object {
            if ($_ -is [System.Management.Automation.ErrorRecord]) {
                Append-LogLine $_.Exception.Message
            } else {
                Append-LogLine "$_"
            }
        }
        if ($null -eq $LASTEXITCODE) {
            return 1
        }
        return [int]$LASTEXITCODE
    } catch {
        Append-LogLine $_.Exception.Message
        return 1
    } finally {
        $ErrorActionPreference = $prevEAP
    }
}

function Abort-RebaseIfActive {
    if ((Test-Path (Join-Path $ProjectDir ".git\rebase-merge")) -or (Test-Path (Join-Path $ProjectDir ".git\rebase-apply"))) {
        Write-Log "[WARN] Aborting interrupted git rebase to keep working tree clean."
        [void](Invoke-LoggedCommand { & git rebase --abort })
    }
}

# Single-instance mutex so Scheduled Task and Startup launcher cannot collide
$mutexName = "Local\ArunKumarArchive_XSync_Mutex"
$mutex = New-Object System.Threading.Mutex($false, $mutexName)
$hasLock = $false

try {
    try {
        $hasLock = $mutex.WaitOne(0)
    } catch [System.Threading.AbandonedMutexException] {
        $hasLock = $true
    }

    if (-not $hasLock) {
        Write-Log "[SKIP] Another X sync instance is already running. Exiting."
        exit 0
    }

    Write-Log "==============================================================="
    Write-Log "   Starting Background X Broadsheet Harvester                  "
    Write-Log "==============================================================="

    # 1. Check internet connectivity to x.com
    try {
        $tcp = New-Object System.Net.Sockets.TcpClient
        $connect = $tcp.BeginConnect("x.com", 443, $null, $null)
        $wait = $connect.AsyncWaitHandle.WaitOne(4000, $false)
        if (-not $wait) {
            $tcp.Close()
            Write-Log "No network connection to x.com. Skipping sync."
            exit 0
        }
        $tcp.EndConnect($connect)
        $tcp.Close()
    } catch {
        Write-Log "Network check warning: $($_.Exception.Message). Proceeding..."
    }

    # 2. Pull remote changes (stay synced with daily HT articles from GitHub Actions)
    Write-Log "Pulling latest changes from origin/main..."
    $pullExit = Invoke-LoggedCommand { & git pull --rebase origin main }
    if ($pullExit -ne 0) {
        Abort-RebaseIfActive
        Write-Log "[ERROR] git pull --rebase origin main failed with exit code $pullExit. Aborting run to protect local state."
        exit $pullExit
    }

    # 3. Execute X Harvester & OCR Engine
    Write-Log "Launching X Harvester & OCR engine..."
    $env:NODE_PATH = "$ProjectDir\crawler\node_modules"
    $env:PATH = "C:\Program Files\Tesseract-OCR;" + $env:PATH

    $nodeExit = Invoke-LoggedCommand { & node "$ProjectDir\crawler\x-sync.js" }
    if ($nodeExit -ne 0) {
        Write-Log "[ERROR] X Harvester exited with code $nodeExit."
    }

    # 4. Check for newly ingested broadsheets
    $gitStatus = & git status --porcelain site/input/Periodic_Article_update/ site/public/documents/ site/src/data/ site/public/
    if ($LASTEXITCODE -ne 0) {
        Write-Log "[ERROR] git status failed with exit code $LASTEXITCODE."
        exit $LASTEXITCODE
    }
    if ($gitStatus) {
        Write-Log "[FOUND] New broadsheet dispatches detected! Validating before commit..."
        $valExit = Invoke-LoggedCommand { & node "$ProjectDir\site\scripts\validate-site.js" }
        if ($valExit -ne 0) {
            Write-Log "[ERROR] Site validation failed (exit code $valExit). Refusing to commit invalid state."
            exit $valExit
        }

        $addExit = Invoke-LoggedCommand { & git add site/input/Periodic_Article_update/ site/public/documents/ site/src/data/ site/public/ reports/ }
        if ($addExit -ne 0) {
            Write-Log "[ERROR] git add failed with exit code $addExit."
            exit $addExit
        }

        $dateStr = Get-Date -Format "yyyy-MM-dd HH:mm"
        $commitExit = Invoke-LoggedCommand { & git commit -m "feat(sync): automated print broadsheet harvest from X [$dateStr]" }
        if ($commitExit -ne 0) {
            Write-Log "[ERROR] git commit failed with exit code $commitExit."
            exit $commitExit
        }

        Write-Log "Pushing updates to GitHub origin/main..."
        $rebaseExit = Invoke-LoggedCommand { & git pull --rebase origin main }
        if ($rebaseExit -ne 0) {
            Abort-RebaseIfActive
            Write-Log "[ERROR] git pull --rebase before push failed with exit code $rebaseExit."
            exit $rebaseExit
        }

        $pushExit = Invoke-LoggedCommand { & git push origin main }
        if ($pushExit -ne 0) {
            Write-Log "[ERROR] git push origin main failed with exit code $pushExit."
            exit $pushExit
        }

        Write-Log "[SUCCESS] Successfully pushed new broadsheets to GitHub. Cloudflare Pages build triggered."
    } elseif ($nodeExit -eq 0) {
        Write-Log "[INFO] Archive is up-to-date with X print dispatches. No new broadsheets."
    }

    Write-Log "==============================================================="
    Write-Log "   Background X Sync Finished (nodeExit=$nodeExit)             "
    Write-Log "==============================================================="

    if ($nodeExit -ne 0) {
        exit $nodeExit
    }
    exit 0
} finally {
    if ($hasLock) {
        try { $mutex.ReleaseMutex() } catch {}
    }
    $mutex.Dispose()
}
