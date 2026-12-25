# Chay boi play.bat, sau khi Windows cap quyen quan tri: go dong ma play.bat cu da them vao file hosts, de launcher goc vao lai server that.
param([string]$file = "$env:SystemRoot\System32\drivers\etc\hosts")
$bytes = [Text.Encoding]::GetEncoding(28591) # moi byte mot ky tu, nen phan con lai cua file giu nguyen tung byte
$old = $bytes.GetString([IO.File]::ReadAllBytes($file))
$name = '(?:www\.)?narutoinfinity\.online'
$new = [regex]::Replace($old, "(?:(?<=\n)\r\n)?(?<![^\n])[ \t]*127\.0\.0\.1(?:[ \t]+$name)+[ \t]*(?:\r?\n|$)", '')
if ($new -cne $old) { [IO.File]::WriteAllBytes($file, $bytes.GetBytes($new)) }
ipconfig /flushdns | Out-Null
