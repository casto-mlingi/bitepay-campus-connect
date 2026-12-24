# Passes EPL from BitePay to the installed Windows printer. Changes no printer or driver setting.
param([Parameter(Mandatory)][string]$Printer, [Parameter(Mandatory)][string]$Origin)
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class Raw {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class DocInfo { public string Name; public string Output; public string Type; }
  [DllImport("winspool.drv", CharSet=CharSet.Unicode)] static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", CharSet=CharSet.Unicode)] static extern int StartDocPrinter(IntPtr h, int level, [In] DocInfo di);
  [DllImport("winspool.drv")] static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int written);
  [DllImport("winspool.drv")] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv")] static extern bool ClosePrinter(IntPtr h);
  public static bool Send(string printer, byte[] data) {
    IntPtr h; if (!OpenPrinter(printer, out h, IntPtr.Zero)) return false;
    var di = new DocInfo { Name = "BitePay labels", Type = "RAW" };
    int written = 0; bool ok = false;
    if (StartDocPrinter(h, 1, di) > 0) { ok = WritePrinter(h, data, data.Length, out written) && written == data.Length; EndDocPrinter(h); }
    ClosePrinter(h); return ok;
  }
}
"@
if (-not (Get-Printer -Name $Printer -ErrorAction SilentlyContinue)) { Write-Host "Printer not found. Installed printers:"; Get-Printer | Select-Object -ExpandProperty Name; exit 1 }
$Origin = $Origin.TrimEnd('/')
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:9110/")
$listener.Start()
Write-Host "Ready: labels from $Origin go to '$Printer'. Keep this window open."
while ($listener.IsListening) {
  $ctx = $listener.GetContext(); $req = $ctx.Request; $res = $ctx.Response
  $message = "ok"
  # Only the BitePay site named above may print.
  if ($req.Headers["Origin"] -ne $Origin) { $res.StatusCode = 403; $message = "This site is not allowed to print" }
  else {
    $res.AddHeader("Access-Control-Allow-Origin", $Origin)
    $res.AddHeader("Access-Control-Allow-Private-Network", "true")
    if ($req.HttpMethod -eq "OPTIONS") { $res.AddHeader("Access-Control-Allow-Headers", "Content-Type") }
    elseif ($req.HttpMethod -eq "POST") {
      $body = (New-Object System.IO.StreamReader($req.InputStream)).ReadToEnd()
      if (-not [Raw]::Send($Printer, [System.Text.Encoding]::ASCII.GetBytes($body))) { $res.StatusCode = 500; $message = "Windows could not send to the printer" }
      else { Write-Host "$(Get-Date -Format T) sent $($body.Length) bytes" }
    }
  }
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($message)
  $res.OutputStream.Write($bytes, 0, $bytes.Length); $res.Close()
}
