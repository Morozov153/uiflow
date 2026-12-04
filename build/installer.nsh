; UIFlow modern HiDPI Windows NSIS installer customization

!ifndef MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH
  !define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH FitControl
!endif
!ifndef MUI_UNWELCOMEFINISHPAGE_BITMAP_STRETCH
  !define MUI_UNWELCOMEFINISHPAGE_BITMAP_STRETCH FitControl
!endif
!ifndef MUI_HEADERIMAGE_BITMAP_STRETCH
  !define MUI_HEADERIMAGE_BITMAP_STRETCH FitControl
!endif

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "$(UIFLOW_WELCOME_TITLE)"
  !define MUI_WELCOMEPAGE_TEXT "$(UIFLOW_WELCOME_TEXT)"
  !insertmacro skipPageIfUpdated
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customHeader
  ; Crisp native scaling on Windows 10/11 HiDPI monitors (125% / 150% / 200%)
  ManifestDPIAware true

  ; Localized modern Welcome copy (Russian & English)
  LangString UIFLOW_WELCOME_TITLE ${LANG_RUSSIAN} "Установка UIFlow"
  LangString UIFLOW_WELCOME_TEXT ${LANG_RUSSIAN} "Мастер установит UIFlow 1.0.0 — локальную студию HTML-макетов с живым холстом, дизайн-линтером и историей версий.$\r$\n$\r$\nДля продолжения нажмите «Далее»."

  LangString UIFLOW_WELCOME_TITLE ${LANG_ENGLISH} "Welcome to UIFlow Setup"
  LangString UIFLOW_WELCOME_TEXT ${LANG_ENGLISH} "This wizard will install UIFlow 1.0.0 — your local-first HTML mockup studio with an infinite canvas, design linter, and version history.$\r$\n$\r$\nClick Next to continue."
!macroend
