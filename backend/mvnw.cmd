@REM Maven Wrapper launcher for Windows
@SETLOCAL
@SET "MVNW_DIR=%~dp0"
@SET "MVNW_DIST=%USERPROFILE%\.m2\wrapper\dists\apache-maven-3.9.11-bin\apache-maven-3.9.11"
@IF NOT EXIST "%MVNW_DIST%\bin\mvn.cmd" (
  @WHERE powershell >NUL 2>NUL || (echo PowerShell is required to bootstrap Maven & exit /b 1)
  @powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $zip=Join-Path $env:TEMP 'apache-maven-3.9.11-bin.zip'; Invoke-WebRequest 'https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.zip' -OutFile $zip; New-Item -ItemType Directory -Force '%MVNW_DIST%\..' | Out-Null; Expand-Archive -Force $zip '%MVNW_DIST%\..'"
)
@CALL "%MVNW_DIST%\bin\mvn.cmd" %*
@ENDLOCAL

