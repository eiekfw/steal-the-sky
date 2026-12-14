param(
  [string]$GithubUser = "eiekfw",
  [string]$RepoName = "steal-the-sky",
  [string]$CommitMessage = "Release STEAL THE SKY v1.0 (Sky Ukiyo-e, Storm Keeper AI, Verlet Drag, Replay & 9-Cloud Celebration)"
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Error "git is not installed or not in PATH. Please run this from a normal Windows CMD/PowerShell with Git installed."
  exit 1
}

if (-not (Test-Path ".git")) {
  git init
  git branch -M main
}

# Ensure repo-local git identity exists (avoids global identity errors on Windows)
$localName = git config user.name 2>$null
if (-not $localName) {
  git config user.name $GithubUser
}
$localEmail = git config user.email 2>$null
if (-not $localEmail) {
  git config user.email "$GithubUser@users.noreply.github.com"
}

git add -A
$status = git status --porcelain
if ($status) {
  git commit -m $CommitMessage
} else {
  Write-Host "No new changes to commit."
}

$remoteUrl = "https://github.com/$GithubUser/$RepoName.git"
$existingRemote = git remote get-url origin 2>$null
if (-not $existingRemote) {
  git remote add origin $remoteUrl
} else {
  git remote set-url origin $remoteUrl
}

Write-Host "Make sure public repo exists at https://github.com/new ($RepoName), then pushing..."
git push -u origin main

Write-Host ""
Write-Host "Next step for free GitHub Pages live URL:"
Write-Host "  1. Open https://github.com/$GithubUser/$RepoName/settings/pages"
Write-Host "  2. Under 'Build and deployment' -> Source, select 'GitHub Actions'"
Write-Host "  3. Live URL will publish at: https://$GithubUser.github.io/$RepoName/"
