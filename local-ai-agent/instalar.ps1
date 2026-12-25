$ErrorActionPreference="Stop"
$base=(Resolve-Path "$PSScriptRoot\..\..").Path
$dir=Join-Path $env:LOCALAPPDATA "VidresSosaVoz"
if (!(Test-Path "$dir\agente.dpapi")) {throw "Falta la credencial local del agente."}
$python=if($env:VS_PYTHON){$env:VS_PYTHON}else{"$base\voz-env\Scripts\python.exe"}
$models=if($env:VS_MODELS_DIR){$env:VS_MODELS_DIR}else{"$base\voz-models"}
& $python -m pip install -r "$PSScriptRoot\requirements.txt"
if($LASTEXITCODE){throw "Error instalando dependencias"}
if(!(Test-Path "$models\piper\es_ES-davefx-medium.onnx") -or !(Test-Path "$models\piper\es_ES-davefx-medium.onnx.json")){
 & $python -m piper_tts.download_voices --data-dir "$models\piper" es_ES-davefx-medium
 if($LASTEXITCODE){throw "Error descargando voz"}
}
Copy-Item "$PSScriptRoot\agent.py","$PSScriptRoot\iniciar.ps1" -Destination $dir
@{models=$models;python=$python}|ConvertTo-Json|Set-Content "$dir\runtime.json" -Encoding UTF8
$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$action=New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$dir+'\iniciar.ps1"') -WorkingDirectory $dir
$trigger=New-ScheduledTaskTrigger -AtLogOn -User $user
$settings=New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -StartWhenAvailable
Register-ScheduledTask -TaskName VidresSosaVoz -Action $action -Trigger $trigger -Settings $settings -User $user -RunLevel Limited -Force
Start-ScheduledTask -TaskName VidresSosaVoz
