@echo off
setlocal
rem Adds (or resets) an MQTT user in the password file used by Mosquitto, then restarts the broker.
rem Usage (cmd as Administrator):  add-mqtt-user.bat [user] [path\to\mosquitto.conf]
rem Defaults: user macbridge, config C:\mosq\mosquitto.conf. Existing users are kept (no -c).

set "USER=%~1"
if "%USER%"=="" set "USER=macbridge"
set "CONF=%~2"
if "%CONF%"=="" set "CONF=C:\mosq\mosquitto.conf"
set "MOSQ=C:\Program Files\mosquitto"

if not exist "%CONF%" (
  echo Configuration introuvable : %CONF%
  echo Donnez son chemin : add-mqtt-user.bat %USER% C:\chemin\mosquitto.conf
  goto :end
)
echo === Configuration utilisee : %CONF%
type "%CONF%"
echo.

set "PWFILE="
for /f "tokens=1,*" %%a in ('findstr /b /c:"password_file" "%CONF%"') do set "PWFILE=%%b"
if "%PWFILE%"=="" (
  echo Aucune ligne password_file dans %CONF% : le broker n'utilise pas de mots de passe.
  goto :end
)
echo === Fichier des mots de passe : %PWFILE%
findstr /b /c:"%USER%:" "%PWFILE%" >nul && (echo %USER% existe deja : son mot de passe va etre remplace.) || (echo %USER% absent : il va etre cree.)
echo.
echo === Tapez deux fois le mot de passe de %USER%
"%MOSQ%\mosquitto_passwd.exe" "%PWFILE%" %USER%
if errorlevel 1 (
  echo Echec de mosquitto_passwd.
  goto :end
)
findstr /b /c:"%USER%:" "%PWFILE%" >nul && echo OK : %USER% est dans %PWFILE%.

echo.
echo === Redemarrage de Mosquitto avec %CONF%
net stop mosquitto >nul 2>&1
taskkill /im mosquitto.exe /f >nul 2>&1
timeout /t 2 /nobreak >nul
start "Mosquitto" "%MOSQ%\mosquitto.exe" -c "%CONF%" -v
echo Mosquitto relance dans une nouvelle fenetre (elle doit afficher : Opening ipv4 listen socket on port 8883).

:end
echo.
pause
