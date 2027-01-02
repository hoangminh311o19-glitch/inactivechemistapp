Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"

!define APP_NAME "Inactive Chemist"
!define APP_VERSION "2.1.3"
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

; Move any locked files (e.g. CoreMessagingXP.dll, WinUI/CLR DLLs) out of the way
; Windows allows renaming mapped DLLs on the same volume even when overwriting fails.
Function MoveLockedFilesInDir
    ; Input: $R8 = target directory, $R7 = trash directory on same volume
    ClearErrors
    FindFirst $R0 $R1 "$R8\*.*"
    ${IfNot} ${Errors}
        ${DoWhile} $R1 != ""
            ${If} $R1 != "."
            ${AndIf} $R1 != ".."
                IfFileExists "$R8\$R1\*.*" _ml_skip_dir 0
                    SetFileAttributes "$R8\$R1" NORMAL
                    Delete "$R8\$R1"
                    IfFileExists "$R8\$R1" 0 _ml_skip_dir
                        CreateDirectory "$R7"
                        Rename "$R8\$R1" "$R7\$R1"
                        Delete /REBOOTOK "$R7\$R1"
                _ml_skip_dir:
            ${EndIf}
            FindNext $R0 $R1
        ${Loop}
        FindClose $R0
    ${EndIf}
FunctionEnd

Section "Cài đặt chính" SecMain
    SetOutPath "$INSTDIR"

    ; 1. Đóng toàn bộ cây tiến trình bản cũ (gồm cả WebView2 & Python con) và chờ thoát hẳn
    nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXE}"'
    Pop $R3
    StrCpy $R2 0
    ${DoWhile} $R2 < 10
        nsExec::ExecToLog '"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq ${APP_EXE}" /NH | find /I "${APP_EXE}"'
        Pop $R3
        ${If} $R3 != 0
            ${ExitDo}
        ${EndIf}
        nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXE}"'
        Pop $R3
        Sleep 400
        IntOp $R2 $R2 + 1
    ${Loop}
    Sleep 600

    ; 2. Dọn các thư mục _old_* còn sót từ lần nâng cấp trước
    ClearErrors
    FindFirst $R0 $R1 "$INSTDIR\_old_*"
    ${IfNot} ${Errors}
        ${DoWhile} $R1 != ""
            RMDir /r "$INSTDIR\$R1"
            FindNext $R0 $R1
        ${Loop}
        FindClose $R0
    ${EndIf}

    ; 3. Xóa/di dời các file cũ đang bị khóa (CoreMessagingXP.dll, DLL/EXE/XBF/PRI...) sang _old_<tick>
    System::Call 'kernel32::GetTickCount()i.R9'
    StrCpy $R8 "$INSTDIR"
    StrCpy $R7 "$INSTDIR\_old_$R9"
    Call MoveLockedFilesInDir

    IfFileExists "$INSTDIR\python-embed\*.*" 0 +4
        StrCpy $R8 "$INSTDIR\python-embed"
        StrCpy $R7 "$INSTDIR\_old_$R9\python-embed"
        Call MoveLockedFilesInDir

    ; 4. Giải nén toàn bộ bản mới
    SetOutPath "$INSTDIR"
    File /r "publish\*.*"

    ; 5. Thử xóa thư mục _old_<tick> ngay nếu Windows đã nhả khóa, không thì xóa khi khởi động lại
    RMDir /r "$INSTDIR\_old_$R9"
    IfFileExists "$INSTDIR\_old_$R9\*.*" 0 +2
        RMDir /r /REBOOTOK "$INSTDIR\_old_$R9"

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
    nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXE}"'
    Sleep 1500
    Delete "$DESKTOP\${APP_NAME}.lnk"
    RMDir /r "$SMPROGRAMS\${APP_NAME}"
    RMDir /r "$INSTDIR"
    RMDir /r /REBOOTOK "$INSTDIR"
    DeleteRegKey HKCU "${REG_KEY}"
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\InactiveChemistNative"
SectionEnd
