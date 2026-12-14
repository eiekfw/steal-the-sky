param(
  [string]$GithubUser = "eiekfw",
  [string]$RepoName = "steal-the-sky",
  [string]$CommitMessage = "Release STEAL THE SKY v1.0 (Sky Ukiyo-e, Storm Keeper AI, 3-Piece 9 HUD & Forged Emblem)"
)

$ErrorActionPreference = "Continue"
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
$remotes = @(git remote)
if ($remotes -contains "origin") {
  git remote set-url origin $remoteUrl
} else {
  git remote add origin $remoteUrl
}

Write-Host "Make sure public repo exists at https://github.com/new ($RepoName), then pushing..."
git push -u origin main
if ($LASTEXITCODE -ne 0) {
  Write-Error "git push failed (exit code $LASTEXITCODE). Make sure https://github.com/$GithubUser/$RepoName exists."
  exit $LASTEXITCODE
}

Write-Host ""
Write-Host "Next step for free GitHub Pages live URL:"
Write-Host "  1. Open https://github.com/$GithubUser/$RepoName/settings/pages"
Write-Host "  2. Under 'Build and deployment' -> Source, select 'GitHub Actions'"
Write-Host "  3. Live URL will publish at: https://$GithubUser.github.io/$RepoName/"
