# Chay boi play.bat, sau khi nguoi choi dong y va Windows cap quyen quan tri.
$file = "$env:SystemRoot\System32\drivers\etc\hosts"
$line = '127.0.0.1 www.narutoinfinity.online'
if (-not (Select-String -Path $file -Pattern '^\s*127\.0\.0\.1\s+www\.narutoinfinity\.online' -Quiet)) {
  Add-Content -Path $file -Value "`r`n$line" -Encoding ASCII
}
