; Script NSIS nâng cấp thông minh cho Inactive Chemist:
; - Nếu máy ĐÃ cài sẵn Inactive Chemist: tự đọc đúng thư mục cài cũ từ Registry (HKCU / HKLM),
;   giữ nguyên vị trí đó để ghi đè nâng cấp trực tiếp, không cần gỡ bản cũ và không mất sổ tay/dữ liệu.
; - Nếu máy CHƯA cài: vẫn hiện đầy đủ màn hình cho người dùng tự chọn ổ đĩa (D:\, E:\...) tùy ý.

!macro customInit
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  ${If} $0 == ""
    ReadRegStr $0 HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  ${EndIf}
  ${If} $0 != ""
    ${If} ${FileExists} "$0\${APP_EXECUTABLE_FILENAME}"
      StrCpy $INSTDIR "$0"
    ${EndIf}
  ${EndIf}
!macroend
