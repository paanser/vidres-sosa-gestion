$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Security
$base=(Resolve-Path "$PSScriptRoot\..\..").Path
$dir=Join-Path $env:LOCALAPPDATA "VidresSosaVoz"
$file=Join-Path $dir "agente.dpapi"
if (!(Test-Path $file)) {throw "Falta la credencial local del agente."}
$pidPath=Join-Path $dir "proceso.txt"
if ((Test-Path $pidPath) -and (Get-Process -Id ([int](Get-Content $pidPath)) -ErrorAction SilentlyContinue)) {throw "Agente ya iniciado. Comprueba proceso.txt."}
$key=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$null,'CurrentUser')
try {
 $env:VS_VOICE_TOKEN=[BitConverter]::ToString($key).Replace('-','').ToLowerInvariant()
 $process=Start-Process -FilePath "$base\voz-env\Scripts\pythonw.exe" -ArgumentList ('"'+$PSScriptRoot+'\agent.py"') -WorkingDirectory $base -WindowStyle Hidden -PassThru
 $process.Id | Set-Content $pidPath
} finally {
 Remove-Item Env:\VS_VOICE_TOKEN
 [Array]::Clear($key,0,$key.Length)
}
