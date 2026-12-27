Unicode true
!include "MUI2.nsh"

!define APP_NAME "Inactive Chemist"
!define APP_VERSION "2.0.6"
!define APP_EXE "InactiveChemistInk.exe"
!define REG_KEY "Software\InactiveChemistNative"

Name "${APP_NAME} ${APP_VERSION} (Native DirectInk)"
OutFile "..\release\Inactive-Chemist-Native-Setup-${APP_VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\InactiveChemist"
InstallDirRegKey HKCU "${REG_KEY}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "..\build\icon.ico"
!define MUI_UNICON "..\build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Mở ${APP_NAME} ngay"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Vietnamese"
!insertmacro MUI_LANGUAGE "English"

Section "Cài đặt chính" SecMain
    SetOutPath "$INSTDIR"

    ; Đóng toàn bộ cây tiến trình bản cũ (gồm cả WebView2) và đợi Windows nhả khóa DLL hoàn toàn
    nsExec::ExecToLog 'taskkill /F /T /IM "${APP_EXE}"'
    Sleep 1800

    File /r "publish\*.*"

    WriteRegStr HKCU "${REG_KEY}" "InstallDir" "$INSTDIR"
    WriteRegStr HKCU "${REG_KEY}" "Version" "${APP_VERSION}"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InactiveChemistNative" "DisplayName" "${APP_NAME} (Native DirectInk)"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InactiveChemistNative" "DisplayVersion" "${APP_VERSION}"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InactiveChemistNative" "DisplayIcon" "$INSTDIR\icon.ico"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InactiveChemistNative" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InactiveChemistNative" "Publisher" "Inactive Chemist"

    WriteUninstaller "$INSTDIR\Uninstall.exe"

    CreateDirectory "$SMPROGRAMS\${APP_NAME}"
    CreateShortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\icon.ico"
    CreateShortcut "$SMPROGRAMS\${APP_NAME}\Gỡ cài đặt ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe"
    CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\icon.ico"
SectionEnd

Section "Uninstall"
    nsExec::ExecToLog 'taskkill /F /T /IM "${APP_EXE}"'
    Sleep 1500
    Delete "$DESKTOP\${APP_NAME}.lnk"
    RMDir /r "$SMPROGRAMS\${APP_NAME}"
    RMDir /r "$INSTDIR"
    DeleteRegKey HKCU "${REG_KEY}"
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InactiveChemistNative"
SectionEnd
