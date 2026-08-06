param(
  [Parameter(Mandatory = $true)][string]$JobsBase64,
  [int]$TimeoutMs = 18000
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class UsagiCreatorWindows {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr extraData);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder className, int maxCount);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint message, IntPtr wParam, IntPtr lParam);

  public static IntPtr[] ChromeWindows() {
    var windows = new List<IntPtr>();
    EnumWindows((handle, _) => {
      if (!IsWindowVisible(handle)) return true;
      uint pid;
      GetWindowThreadProcessId(handle, out pid);
      try {
        if (!String.Equals(System.Diagnostics.Process.GetProcessById((int)pid).ProcessName, "chrome", StringComparison.OrdinalIgnoreCase)) return true;
      } catch { return true; }
      var name = new StringBuilder(256);
      GetClassName(handle, name, name.Capacity);
      if (name.ToString().StartsWith("Chrome_WidgetWin_", StringComparison.Ordinal)) windows.Add(handle);
      return true;
    }, IntPtr.Zero);
    return windows.ToArray();
  }

  public static void Close(IntPtr handle) {
    PostMessage(handle, 0x0010, IntPtr.Zero, IntPtr.Zero);
  }
}
'@

$jobsJson = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($JobsBase64))
$jobs = @((ConvertFrom-Json $jobsJson))
$pending = @{}
foreach ($job in $jobs) { $pending[[string]$job.jobId] = $job }
$results = New-Object System.Collections.Generic.List[object]
$windowByJob = @{}
$seenHandles = @{}
$baselineHandles = @{}
foreach ($handle in [UsagiCreatorWindows]::ChromeWindows()) {
  $baselineHandles[[string]$handle] = $true
}
$textByJob = @{}
$lastTextByJob = @{}
$lastDiagnosticsByJob = @{}
$stableAtByJob = @{}
$startedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$deadline = $startedAt + $TimeoutMs

function Find-JobId([System.Windows.Automation.AutomationElement]$root) {
  $edits = $root.FindAll(
    [System.Windows.Automation.TreeScope]::Descendants,
    (New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
      [System.Windows.Automation.ControlType]::Edit
    ))
  )
  foreach ($edit in $edits) {
    try {
      $value = $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
      if ($value -match 'usagi_creator_job=([0-9a-f-]+)') { return $Matches[1] }
    } catch {}
  }
  return ''
}

function Read-DocumentText([System.Windows.Automation.AutomationElement]$root) {
  $documents = $root.FindAll(
    [System.Windows.Automation.TreeScope]::Descendants,
    (New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
      [System.Windows.Automation.ControlType]::Document
    ))
  )
  $best = ''
  foreach ($document in $documents) {
    try {
      $pattern = $document.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
      $value = $pattern.DocumentRange.GetText(-1)
      if ($value.Length -gt $best.Length) { $best = $value }
    } catch {}
  }
  return $best
}

function Read-WindowDiagnostics([System.Windows.Automation.AutomationElement]$root, [string]$text) {
  $address = ''
  try {
    $edits = $root.FindAll(
      [System.Windows.Automation.TreeScope]::Descendants,
      (New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Edit
      ))
    )
    foreach ($edit in $edits) {
      try {
        $value = $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
        if ($value -match '^https?://') { $address = $value; break }
      } catch {}
    }
  } catch {}
  $compactText = ([string]$text).Replace("`r", ' ').Replace("`n", ' ').Trim()
  return [pscustomobject]@{
    windowTitle = [string]$root.Current.Name
    address = $address
    textLength = ([string]$text).Length
    textPreview = $compactText.Substring(0, [Math]::Min(500, $compactText.Length))
  }
}

while ($pending.Count -gt 0 -and [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -lt $deadline) {
  if ($windowByJob.Count -lt $jobs.Count) {
    foreach ($handle in [UsagiCreatorWindows]::ChromeWindows()) {
      if ($seenHandles.ContainsKey([string]$handle)) { continue }
      try {
        $root = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
        $jobId = Find-JobId $root
        # The creator site can remove the URL fragment before UI Automation reads
        # the address bar. A single-account batch can safely claim its only new
        # Chrome window because all pre-existing handles were captured above.
        if (!$jobId -and $jobs.Count -eq 1 -and $pending.Count -eq 1 -and !$baselineHandles.ContainsKey([string]$handle)) {
          $jobId = [string](@($pending.Keys)[0])
        }
        if (!$jobId -or !$pending.ContainsKey($jobId)) { continue }
        $windowByJob[$jobId] = $handle
        $seenHandles[[string]$handle] = $true
      } catch {}
    }
  }
  foreach ($jobId in @($pending.Keys)) {
    if (!$windowByJob[$jobId]) { continue }
    try {
      $handle = $windowByJob[$jobId]
      $root = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
      $text = Read-DocumentText $root
      $lastTextByJob[$jobId] = $text
      $lastDiagnosticsByJob[$jobId] = Read-WindowDiagnostics $root $text
      $needsLogin = $text -match '\u626b\u7801\u767b\u5f55|\u9a8c\u8bc1\u7801\u767b\u5f55|\u767b\u5f55/\u6ce8\u518c|\u767b\u5f55\u6296\u97f3'
      if ($needsLogin) {
        $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        $job = $pending[$jobId]
        $results.Add([pscustomobject]@{
          jobId = $jobId
          accountName = $job.accountName
          ok = $false
          windowHandle = [string]$handle
          needLogin = $true
          elapsedMs = $now - $startedAt
          text = ''
          diagnostics = $lastDiagnosticsByJob[$jobId]
          error = 'Douyin creator profile is not logged in'
        })
        $pending.Remove($jobId)
        continue
      }
      $hasWorks = $text -match '\d{4}\D\d{2}\D\d{2}\D+\d{2}:\d{2}' -and $text -match '\u64ad\u653e'
      if (!$hasWorks) { continue }
      $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      if ($textByJob[$jobId] -eq $text) {
        if (!$stableAtByJob[$jobId]) { $stableAtByJob[$jobId] = $now }
      } else {
        $textByJob[$jobId] = $text
        $stableAtByJob[$jobId] = $now
      }
      if ($now - $stableAtByJob[$jobId] -lt 350) { continue }
      $job = $pending[$jobId]
      $results.Add([pscustomobject]@{
        jobId = $jobId
        accountName = $job.accountName
        ok = $true
        windowHandle = [string]$handle
        elapsedMs = $now - $startedAt
        text = $text
        diagnostics = $lastDiagnosticsByJob[$jobId]
        error = ''
      })
      $pending.Remove($jobId)
    } catch {}
  }
  Start-Sleep -Milliseconds 150
}

foreach ($jobId in @($pending.Keys)) {
  $job = $pending[$jobId]
  $lastText = [string]$lastTextByJob[$jobId]
  $needsLogin = $lastText -match '\u626b\u7801\u767b\u5f55|\u9a8c\u8bc1\u7801\u767b\u5f55|\u767b\u5f55/\u6ce8\u518c|\u767b\u5f55\u6296\u97f3'
  $results.Add([pscustomobject]@{
    jobId = $jobId
    accountName = $job.accountName
    ok = $false
    windowHandle = $(if ($windowByJob[$jobId]) { [string]$windowByJob[$jobId] } else { '' })
    needLogin = $needsLogin
    elapsedMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - $startedAt
    text = ''
    diagnostics = $lastDiagnosticsByJob[$jobId]
    error = $(if ($needsLogin) { 'Douyin creator profile is not logged in' } else { 'Creator page did not expose loaded works before timeout' })
  })
}

$results | ConvertTo-Json -Depth 5 -Compress
