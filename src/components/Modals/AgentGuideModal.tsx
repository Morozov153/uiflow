import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import {
  AI_LANGUAGES,
  buildKickoffPrompt,
  findAiLanguage,
  type KickoffPreset,
} from '../../shared/kickoff-prompts'
import type {
  DesignSourceMode,
  DesignStatus,
  Locale,
  ProjectDocsSnapshot,
} from '../../shared/types'
import {
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  CopyIcon,
  GlobeIcon,
  PencilEditIcon,
  RestoreArrowIcon,
  SearchIcon,
} from '../Icons'
import { SlidingSegmentedControl } from '../SlidingSegmentedControl'

export type AgentGuideTab = 'kickoff' | 'agents' | 'design' | 'index' | 'lint'

type VisibleGuideTab = 'kickoff' | 'index' | 'lint' | 'agents'

interface AgentGuideModalProps {
  projectName: string
  projectRootPath: string
  designStatus: DesignStatus
  designSourceMode?: DesignSourceMode
  sourceFolders?: string[]
  referenceFolders?: string[]
  aiReplyLanguage?: string
  defaultLocale: Locale
  initialTab?: AgentGuideTab
  isBusy: boolean
  onChangeAiLanguage: (langCode: string) => void
  onEditFolders: () => void
  onRegenerateAgents?: (targetLocale?: Locale) => Promise<void>
  onCopyText: (text: string) => Promise<void>
  onClose: () => void
}

function formatAttachedFoldersBadge(
  count: number,
  mode: DesignSourceMode,
  t: ReturnType<typeof useI18n>['t'],
): string {
  if (count === 0) {
    return mode === 'existing'
      ? t('aiSetup.noFoldersAttached')
      : t('aiSetup.scratchModeBadge')
  }
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) {
    return t('aiSetup.foldersMany', { count })
  }
  if (mod10 === 1) {
    return t('aiSetup.foldersOne', { count })
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return t('aiSetup.foldersFew', { count })
  }
  return t('aiSetup.foldersMany', { count })
}

export function AgentGuideModal({
  projectName,
  projectRootPath,
  designStatus,
  designSourceMode,
  sourceFolders = [],
  referenceFolders = [],
  aiReplyLanguage,
  defaultLocale,
  initialTab = 'kickoff',
  isBusy,
  onChangeAiLanguage,
  onEditFolders,
  onRegenerateAgents,
  onCopyText,
  onClose,
}: AgentGuideModalProps) {
  const { locale, t } = useI18n()
  const [activeTab, setActiveTab] = useState<VisibleGuideTab>(
    initialTab === 'index' || initialTab === 'lint' || initialTab === 'agents'
      ? initialTab
      : 'kickoff',
  )
  const [docs, setDocs] = useState<ProjectDocsSnapshot | null>(null)
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)
  const [selectedLang, setSelectedLang] = useState<string>(aiReplyLanguage || defaultLocale)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [langQuery, setLangQuery] = useState('')
  const comboboxRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const refreshDocs = useCallback(async () => {
    const api = window.uiflow
    if (!api) return
    const snapshot = await api.readProjectDocs().catch(() => null)
    if (snapshot) setDocs(snapshot)
  }, [])

  useEffect(() => {
    if (activeTab !== 'kickoff') {
      void refreshDocs()
    }
  }, [activeTab, refreshDocs])

  useEffect(() => {
    if (aiReplyLanguage) {
      setSelectedLang(aiReplyLanguage)
    }
  }, [aiReplyLanguage])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (dropdownOpen) {
        setDropdownOpen(false)
      } else if (!isBusy) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [dropdownOpen, isBusy, onClose])

  useEffect(() => {
    if (!dropdownOpen) return
    const timer = setTimeout(() => searchInputRef.current?.focus(), 20)
    const handleClickOutside = (event: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(event.target as Node)) {
        setDropdownOpen(false)
      }
    }
    window.addEventListener('mousedown', handleClickOutside)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('mousedown', handleClickOutside)
    }
  }, [dropdownOpen])

  const effectiveMode: DesignSourceMode =
    designSourceMode ?? (sourceFolders.length > 0 ? 'existing' : 'scratch')

  const preset: KickoffPreset =
    designStatus === 'ready' && sourceFolders.length === 0 && referenceFolders.length === 0
      ? 'ready'
      : effectiveMode === 'existing'
        ? 'existing'
        : 'new'

  const currentLang = useMemo(() => findAiLanguage(selectedLang), [selectedLang])

  const filteredLanguages = useMemo(() => {
    const q = langQuery.trim().toLowerCase()
    if (!q) return AI_LANGUAGES
    return AI_LANGUAGES.filter(
      (lang) =>
        lang.labelRu.toLowerCase().includes(q) ||
        lang.labelEn.toLowerCase().includes(q) ||
        lang.searchAliases.toLowerCase().includes(q),
    )
  }, [langQuery])

  const kickoffPrompt = useMemo(
    () =>
      buildKickoffPrompt({
        preset,
        uiflowPath: projectRootPath,
        sourceFolders,
        referenceFolders,
        replyLanguage: selectedLang,
      }),
    [preset, projectRootPath, referenceFolders, selectedLang, sourceFolders],
  )

  const attachedCount =
    effectiveMode === 'existing' ? sourceFolders.length : referenceFolders.length

  const promptLines = useMemo(() => kickoffPrompt.split('\n'), [kickoffPrompt])

  const handleSelectLanguage = (code: string) => {
    setSelectedLang(code)
    setDropdownOpen(false)
    setLangQuery('')
    onChangeAiLanguage(code)
  }

  const activeDocText =
    activeTab === 'index'
      ? docs?.componentsIndexMd
      : activeTab === 'lint'
        ? docs?.lintReportMd
        : activeTab === 'agents'
          ? docs?.agentsMd
          : kickoffPrompt

  const handleRegenerateClick = async () => {
    if (!onRegenerateAgents) return
    if (docs?.agentsModifiedManually && !confirmOverwrite) {
      setConfirmOverwrite(true)
      return
    }
    setConfirmOverwrite(false)
    await onRegenerateAgents(locale)
    await refreshDocs()
  }

  return (
    <div
      className="uf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('aiSetup.title')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isBusy) onClose()
      }}
    >
      <div className="uf-modal-card is-allow-overflow">
        <header className="uf-modal-header">
          <div className="uf-modal-title-block">
            <h2 className="uf-modal-title">{t('aiSetup.title')}</h2>
            <p className="uf-modal-subtitle">
              {t('aiSetup.subtitle', { name: projectName })}
            </p>
          </div>
          <button
            type="button"
            className="uf-icon-btn"
            aria-label={t('common.close')}
            title={t('common.close')}
            disabled={isBusy}
            onClick={onClose}
          >
            <CloseIcon size={16} />
          </button>
        </header>

        <div className="uf-modal-body is-allow-overflow">
          <SlidingSegmentedControl<VisibleGuideTab>
            fullWidth
            value={activeTab}
            onChange={(tab) => {
              setActiveTab(tab)
              setConfirmOverwrite(false)
            }}
            ariaLabel={t('aiSetup.title')}
            options={[
              { value: 'kickoff', label: t('agentGuide.tabKickoff') },
              { value: 'index', label: t('agentGuide.tabIndex') },
              { value: 'lint', label: t('agentGuide.tabLint') },
              { value: 'agents', label: 'AGENTS.md' },
            ]}
          />

          {activeTab === 'kickoff' ? (
            <>
              <div className="uf-callout-box">
                <p className="uf-callout-title">{t('aiSetup.calloutTitle')}</p>
                <p className="uf-callout-desc">{t('aiSetup.calloutDesc')}</p>
              </div>

              <div className="uf-prompt-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="uf-label">{t('aiSetup.langLabel')}</span>
                  <div className="uf-combobox-wrap" ref={comboboxRef}>
                    <button
                      type="button"
                      className="uf-combobox-trigger"
                      aria-expanded={dropdownOpen}
                      aria-haspopup="listbox"
                      onClick={() => setDropdownOpen((prev) => !prev)}
                    >
                      <span
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}
                      >
                        <GlobeIcon size={13} />
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {locale === 'ru' ? currentLang.labelRu : currentLang.labelEn}
                        </span>
                      </span>
                      <ChevronDownIcon size={12} />
                    </button>

                    {dropdownOpen && (
                      <div className="uf-combobox-menu" role="listbox">
                        <div className="uf-combobox-search">
                          <SearchIcon size={12} />
                          <input
                            ref={searchInputRef}
                            type="search"
                            value={langQuery}
                            onChange={(e) => setLangQuery(e.target.value)}
                            placeholder={t('aiSetup.langSearchPlaceholder')}
                            aria-label={t('aiSetup.langSearchPlaceholder')}
                          />
                        </div>
                        <div className="uf-combobox-list">
                          {filteredLanguages.map((lang) => {
                            const isSelected = lang.code === currentLang.code
                            return (
                              <button
                                key={lang.code}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                className={`uf-combobox-opt ${isSelected ? 'is-selected' : ''}`}
                                onClick={() => handleSelectLanguage(lang.code)}
                              >
                                <span>{locale === 'ru' ? lang.labelRu : lang.labelEn}</span>
                                {isSelected && <CheckIcon size={12} />}
                              </button>
                            )
                          })}
                          {filteredLanguages.length === 0 && (
                            <div className="uf-combobox-opt" style={{ opacity: 0.6 }}>
                              {t('layers.noMatches')}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <span className="uf-pill is-selection">
                  {formatAttachedFoldersBadge(attachedCount, effectiveMode, t)}
                </span>
              </div>

              <div className="uf-prompt-box" aria-label={t('aiSetup.promptPreviewAria')}>
                {promptLines.map((line, index) => {
                  if (!line) return <div key={index} style={{ height: 4 }} />
                  const colonIdx = line.indexOf(':')
                  if (
                    line.startsWith('UIFlow workspace:') ||
                    line.startsWith('Source product folders') ||
                    line.startsWith('Source product codebase:') ||
                    line.startsWith('Reference folders')
                  ) {
                    const head = colonIdx >= 0 ? line.slice(0, colonIdx + 1) : line
                    const rest = colonIdx >= 0 ? line.slice(colonIdx + 1) : ''
                    return (
                      <div key={index}>
                        <span className="uf-prompt-highlight">{head}</span>
                        {rest}
                      </div>
                    )
                  }
                  if (line.startsWith('- "')) {
                    return (
                      <div key={index} className="uf-prompt-line-muted">
                        {line}
                      </div>
                    )
                  }
                  return <div key={index}>{line}</div>
                })}
              </div>
            </>
          ) : (
            <>
              {activeTab === 'agents' && onRegenerateAgents && (
                <div className="uf-setting-row">
                  <div className="uf-setting-copy">
                    <span className="uf-setting-title">{t('agentGuide.regenerate')}</span>
                    <span className="uf-setting-desc">
                      {confirmOverwrite
                        ? t('agentGuide.manualEditWarning')
                        : t('agentGuide.regenHint')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={confirmOverwrite ? 'uf-btn-primary' : 'uf-btn-secondary'}
                    disabled={isBusy}
                    onClick={() => void handleRegenerateClick()}
                  >
                    <RestoreArrowIcon size={13} />
                    <span>
                      {confirmOverwrite
                        ? t('agentGuide.confirmOverwrite')
                        : t('agentGuide.regenerate')}
                    </span>
                  </button>
                </div>
              )}

              <div className="uf-prompt-box" style={{ flex: 1, minHeight: 0 }}>
                {activeDocText ? (
                  <pre className="uf-doc-pre">{activeDocText}</pre>
                ) : (
                  <span className="uf-field-hint">{t('agentGuide.fileMissing')}</span>
                )}
              </div>
            </>
          )}
        </div>

        <footer className="uf-modal-footer">
          <button type="button" className="uf-btn-secondary" onClick={onEditFolders}>
            <PencilEditIcon size={13} />
            <span>{t('aiSetup.editFolders')}</span>
          </button>
          <div className="uf-modal-footer-actions">
            <button type="button" className="uf-btn-secondary" onClick={onClose}>
              {t('aiSetup.goToCanvas')}
            </button>
            <button
              type="button"
              className="uf-btn-primary"
              disabled={!activeDocText}
              onClick={() => {
                if (activeDocText) void onCopyText(activeDocText)
              }}
            >
              <CopyIcon size={14} />
              <span>
                {activeTab === 'kickoff' ? t('aiSetup.copyInstruction') : t('agentGuide.copy')}
              </span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
