$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Security
$dir=Join-Path $env:LOCALAPPDATA "VidresSosaVoz"
$file=Join-Path $dir "agente.dpapi"
if (!(Test-Path $file)) {throw "Falta la credencial local del agente."}
$config=Get-Content "$dir\runtime.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$env:VS_MODELS_DIR=$config.models
$python=if($env:VS_PYTHON){$env:VS_PYTHON}else{$config.python}
while ($true) {
$key=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$null,'CurrentUser')
try {
 $env:VS_VOICE_TOKEN=[BitConverter]::ToString($key).Replace('-','').ToLowerInvariant()
 & $python "$dir\agent.py"
 if ($LASTEXITCODE -eq 0) {exit 0}
} finally {
 Remove-Item Env:\VS_VOICE_TOKEN
 [Array]::Clear($key,0,$key.Length)
}

 "Reiniciando" | Set-Content "$dir\estado.txt"
 Start-Sleep -Seconds 5
}
