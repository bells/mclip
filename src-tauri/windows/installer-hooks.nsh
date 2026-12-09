; Tauri 2.10.1 saves the ShellLink even if loading it failed. On a shared
; Desktop that can leave a .lnk containing only the AppUserModelID.
!macroundef SetLnkAppUserModelId

!macro MclipSetShortcutAppId shortcut
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
    ${If} $1 P<> 0
      ${IPersistFile::Load} $1 '("${shortcut}", ${STGM_READWRITE})i.r6'
      ${If} $6 = 0
        ${IUnknown::QueryInterface} $0 '("${IID_IPropertyStore}",.r2)'
        ${If} $2 P<> 0
          System::Call 'Oleaut32::SysAllocString(w "${BUNDLEID}")p.r3'
          System::Call '*${SYSSTRUCT_PROPERTYKEY}(${PKEY_AppUserModel_ID})p.r4'
          System::Call '*${SYSSTRUCT_PROPVARIANT}(${VT_BSTR},,&i4 $3)p.r5'
          ${IPropertyStore::SetValue} $2 '($4,$5)i.r6'
          ${If} $6 = 0
            ${IPropertyStore::Commit} $2 '()i.r6'
            ${If} $6 = 0
              ${IPersistFile::Save} $1 '("${shortcut}",1)'
            ${EndIf}
          ${EndIf}
          System::Call 'Oleaut32::SysFreeString(p r3)'
          System::Free $4
          System::Free $5
          ${IUnknown::Release} $2 ""
        ${EndIf}
      ${EndIf}
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
!macroend

!macro MclipWriteDesktopShortcut
  InitPluginsDir
  ClearErrors
  CreateShortcut "$PLUGINSDIR\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe" "" "$INSTDIR\${MAINBINARYNAME}.exe" 0
  ${IfNot} ${Errors}
    !insertmacro MclipSetShortcutAppId "$PLUGINSDIR\${PRODUCTNAME}.lnk"
    ClearErrors
    CopyFiles /SILENT "$PLUGINSDIR\${PRODUCTNAME}.lnk" "$DESKTOP"
  ${EndIf}
  ${If} ${Errors}
    DetailPrint "Could not write the ${PRODUCTNAME} desktop shortcut."
  ${EndIf}
!macroend

!macro SetLnkAppUserModelId shortcut
  !if "${shortcut}" == "$DESKTOP\${PRODUCTNAME}.lnk"
    !insertmacro MclipWriteDesktopShortcut
  !else
    !insertmacro MclipSetShortcutAppId "${shortcut}"
  !endif
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Tauri keeps existing shortcuts in update mode. Inspect a local copy so
  ; a shared Desktop cannot interfere with the ShellLink read during repair.
  ${If} $NoShortcutMode <> 1
  ${AndIf} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
    InitPluginsDir
    ClearErrors
    CopyFiles /SILENT "$DESKTOP\${PRODUCTNAME}.lnk" "$PLUGINSDIR"
    ${IfNot} ${Errors}
      StrCpy $7 0
      !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
      ${If} $0 P<> 0
        ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
        ${If} $1 P<> 0
          ${IPersistFile::Load} $1 '("$PLUGINSDIR\${PRODUCTNAME}.lnk", ${STGM_READ})i.r6'
          ${If} $6 = 0
            ${IUnknown::QueryInterface} $0 '("${IID_IShellLinkDataList}",.r2)'
            ${If} $2 P<> 0
              ${IShellLinkDataList::GetFlags} $2 '(.r3)i.r6'
              ${If} $6 = 0
                ; Target ID list, link info, relative, expandable, or MSI target.
                IntOp $3 $3 & 0x120B
                ${If} $3 = 0
                  StrCpy $7 1
                ${EndIf}
              ${EndIf}
              ${IUnknown::Release} $2 ""
            ${EndIf}
          ${EndIf}
          ${IUnknown::Release} $1 ""
        ${EndIf}
        ${IUnknown::Release} $0 ""
      ${EndIf}
      ${If} $7 = 1
        !insertmacro MclipWriteDesktopShortcut
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
