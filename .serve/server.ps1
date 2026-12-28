$root = (Resolve-Path "game").Path
$port = 8123
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$port/")
$listener.Start()

$mime = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "text/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".ico"  = "image/x-icon"
}

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  try {
    $rel = [System.Uri]::UnescapeDataString($req.Url.AbsolutePath.TrimStart("/"))
    if ([string]::IsNullOrWhiteSpace($rel)) { $rel = "index.html" }
    $path = Join-Path $root $rel
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
      $res.StatusCode = 404
      $body = [Text.Encoding]::UTF8.GetBytes("404 Not Found")
      $res.ContentType = "text/plain; charset=utf-8"
      $res.OutputStream.Write($body, 0, $body.Length)
      $res.Close()
      continue
    }
    $ext = [IO.Path]::GetExtension($path).ToLower()
    if (-not $mime.ContainsKey($ext)) { $ext = ".bin" }
    $res.ContentType = $mime[$ext]
    $body = [IO.File]::ReadAllBytes($path)
    $res.OutputStream.Write($body, 0, $body.Length)
  } catch {
    try { $res.Abort() } catch { }
  } finally {
    $res.Close()
  }
}
