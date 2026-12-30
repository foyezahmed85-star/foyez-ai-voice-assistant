@echo off
setlocal
cd /d "%~dp0"
set "APP_NAME=Foyez AI Voice Assistant"
set "EXE=%~dp0Foyez AI Voice Assistant.exe"

if not exist "%EXE%" (
  echo Could not find "Foyez AI Voice Assistant.exe" next to this INSTALL.bat.
  echo Please extract the whole zip first, then run INSTALL.bat inside the extracted folder.
  pause
  exit /b 1
)

echo Creating Desktop and Start Menu shortcuts...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$exe = $env:EXE; $name = $env:APP_NAME; $dir = Split-Path $exe;" ^
  "$shell = New-Object -ComObject WScript.Shell;" ^
  "foreach ($place in @('Desktop','Programs')) {" ^
  "  $path = Join-Path ([Environment]::GetFolderPath($place)) ($name + '.lnk');" ^
  "  $link = $shell.CreateShortcut($path);" ^
  "  $link.TargetPath = $exe;" ^
  "  $link.WorkingDirectory = $dir;" ^
  "  $link.IconLocation = $exe + ',0';" ^
  "  $link.Description = 'Foyez AI Voice Assistant';" ^
  "  $link.Save();" ^
  "}"

if errorlevel 1 (
  echo Shortcut creation failed. You can still open the app by double-clicking the exe.
  pause
  exit /b 1
)

echo Done. Open "Foyez AI Voice Assistant" from your Desktop or Start Menu.
echo No Node.js or npm is needed - this app is ready to run.
pause
endlocal
