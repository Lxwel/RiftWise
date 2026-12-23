; Retire l'inscription laissée par les versions installées à la main avant les mises à jour automatiques.
!macro customInstall
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Riftwise"
  Delete "$INSTDIR\Desinstaller Riftwise.exe"
!macroend
