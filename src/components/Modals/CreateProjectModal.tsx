import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../../i18n'
import type { CreateProjectOptions, DesignSourceMode } from '../../shared/types'
import {
  CloseIcon,
  FolderIcon,
  FolderOpenIcon,
  ImageRefIcon,
  PlusIcon,
} from '../Icons'

interface CreateProjectModalProps {
  mode?: 'create' | 'edit' | 'edit-card'
  initialName?: string
  initialFolderPath?: string
  initialDesignSourceMode?: DesignSourceMode
  initialSourceFolders?: string[]
  initialReferenceFolders?: string[]
  isSubmitting: boolean
  onSubmit: (options: CreateProjectOptions) => Promise<void>
  onClose: () => void
}

function folderBaseName(folderPath: string): string {
  const clean = folderPath.replace(/[\\/]+$/, '')
  const parts = clean.split(/[\\/]/)
  return parts[parts.length - 1] || clean
}

function extractRawPathsFromDrop(dataTransfer: DataTransfer): string[] {
  const raw: string[] = []
  const api = window.uiflow
  if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (let i = 0; i < dataTransfer.files.length; i += 1) {
      const file = dataTransfer.files[i]
      const viaWebUtils = api?.getPathForFile?.(file)
      const legacyPath = (file as File & { path?: string }).path
      const candidate = viaWebUtils || legacyPath || ''
      if (candidate) raw.push(candidate)
    }
  }
  if (raw.length === 0) {
    const uriList = dataTransfer.getData('text/uri-list') || dataTransfer.getData('text/plain')
    if (uriList) {
      for (const line of uriList.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        if (trimmed.toLowerCase().startsWith('file://')) {
          try {
            let decoded = decodeURIComponent(trimmed.replace(/^file:\/\//i, ''))
            if (/^\/[a-zA-Z]:/.test(decoded)) decoded = decoded.slice(1)
            raw.push(decoded.replace(/\//g, '\\'))
          } catch {
            // ignore malformed URI
          }
        } else if (/^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith('\\\\')) {
          raw.push(trimmed)
        }
      }
    }
  }
  return raw
}

export function CreateProjectModal({
  mode = 'create',
  initialName = '',
  initialFolderPath = '',
  initialDesignSourceMode = 'scratch',
  initialSourceFolders = [],
  initialReferenceFolders = [],
  isSubmitting,
  onSubmit,
  onClose,
}: CreateProjectModalProps) {
  const { t } = useI18n()
  const [name, setName] = useState(initialName)
  const [folderPath, setFolderPath] = useState(initialFolderPath)
  const [designSourceMode, setDesignSourceMode] =
    useState<DesignSourceMode>(initialDesignSourceMode)
  const [sourceFolders, setSourceFolders] = useState<string[]>(initialSourceFolders)
  const [referenceFolders, setReferenceFolders] = useState<string[]>(initialReferenceFolders)
  const [isWorkspaceDragOver, setIsWorkspaceDragOver] = useState(false)
  const [isExtraDragOver, setIsExtraDragOver] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isSubmitting, onClose])
  const canEditFolderPath = mode === 'create' || mode === 'edit-card'
  const modalTitle =
    mode === 'edit'
      ? t('createProject.editTitle')
      : mode === 'edit-card'
        ? t('createProject.editCardTitle')
        : t('createProject.title')
  const submitLabel =
    mode === 'edit'
      ? t('createProject.saveFolders')
      : mode === 'edit-card'
        ? t('createProject.saveChanges')
        : t('createProject.submit')

  const resolveDroppedFolders = useCallback(async (dataTransfer: DataTransfer): Promise<string[]> => {
    const rawPaths = extractRawPathsFromDrop(dataTransfer)
    if (rawPaths.length === 0) return []
    const api = window.uiflow
    if (api?.resolveDroppedDirectories) {
      return api.resolveDroppedDirectories(rawPaths)
    }
    return rawPaths
  }, [])

  const applyWorkspaceFolder = useCallback(
    (picked: string) => {
      setFolderPath(picked)
      if (!name.trim()) {
        setName(folderBaseName(picked))
      }
    },
    [name],
  )

  const appendExtraFolders = useCallback(
    (folders: string[]) => {
      if (folders.length === 0) return
      const appendUnique = (prev: string[]) => {
        const existingLower = new Set(prev.map((p) => p.toLowerCase()))
        const next = [...prev]
        for (const folder of folders) {
          if (!existingLower.has(folder.toLowerCase())) {
            existingLower.add(folder.toLowerCase())
            next.push(folder)
          }
        }
        return next
      }
      if (designSourceMode === 'scratch') {
        setReferenceFolders(appendUnique)
      } else {
        setSourceFolders(appendUnique)
      }
    },
    [designSourceMode],
  )

  const handlePickWorkspaceFolder = async () => {
    const picked = await window.uiflow?.pickProjectFolder()
    if (!picked) return
    applyWorkspaceFolder(picked)
  }

  const handleAddFolder = async () => {
    const picked = await window.uiflow?.pickProjectFolder()
    if (!picked) return
    appendExtraFolders([picked])
  }

  const handleWorkspaceDrop = async (event: React.DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setIsWorkspaceDragOver(false)
    if (!canEditFolderPath || isSubmitting) return
    const folders = await resolveDroppedFolders(event.dataTransfer)
    if (folders[0]) {
      applyWorkspaceFolder(folders[0])
    }
  }

  const handleExtraDrop = async (event: React.DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setIsExtraDragOver(false)
    if (isSubmitting) return
    const folders = await resolveDroppedFolders(event.dataTransfer)
    appendExtraFolders(folders)
  }

  const handleRemoveFolder = (target: string) => {
    if (designSourceMode === 'scratch') {
      setReferenceFolders((prev) => prev.filter((item) => item !== target))
    } else {
      setSourceFolders((prev) => prev.filter((item) => item !== target))
    }
  }

  const canSubmit = folderPath.trim().length > 0 && !isSubmitting

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    const finalName = name.trim() || folderBaseName(folderPath.trim())
    await onSubmit({
      name: finalName,
      folderPath: folderPath.trim(),
      designSourceMode,
      sourceFolders,
      referenceFolders,
    })
  }

  const activeFolders = designSourceMode === 'scratch' ? referenceFolders : sourceFolders

  return (
    <div
      className="uf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose()
      }}
      onDragOver={(event) => {
        event.preventDefault()
      }}
      onDrop={(event) => {
        event.preventDefault()
        setIsWorkspaceDragOver(false)
        setIsExtraDragOver(false)
      }}
    >
      <form className="uf-modal-card" onSubmit={(e) => void handleSubmit(e)}>
        <header className="uf-modal-header">
          <div className="uf-modal-title-block">
            <h2 className="uf-modal-title">{modalTitle}</h2>
            <p className="uf-modal-subtitle">
              {designSourceMode === 'scratch'
                ? t('createProject.subtitleScratch')
                : t('createProject.subtitleExisting')}
            </p>
          </div>
          <button
            type="button"
            className="uf-icon-btn"
            aria-label={t('common.close')}
            title={t('common.close')}
            disabled={isSubmitting}
            onClick={onClose}
          >
            <CloseIcon size={16} />
          </button>
        </header>

        <div className="uf-modal-body">
          <div className="uf-field">
            <label className="uf-label" htmlFor="uf-create-name">
              {t('createProject.nameLabel')}
            </label>
            <input
              id="uf-create-name"
              type="text"
              className="uf-input"
              placeholder={t('createProject.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="uf-field">
            <div className="uf-field-head">
              <label className="uf-label" htmlFor="uf-create-folder">
                {t('createProject.folderLabel')}
              </label>
              <span className="uf-field-hint">{t('createProject.folderHint')}</span>
            </div>
            <div
              className={`uf-input-row uf-drop-target ${
                isWorkspaceDragOver && canEditFolderPath ? 'is-drag-over' : ''
              }`}
              onDragEnter={(event) => {
                if (!canEditFolderPath || isSubmitting) return
                event.preventDefault()
                event.stopPropagation()
                setIsWorkspaceDragOver(true)
              }}
              onDragOver={(event) => {
                if (!canEditFolderPath || isSubmitting) return
                event.preventDefault()
                event.stopPropagation()
                event.dataTransfer.dropEffect = 'copy'
                if (!isWorkspaceDragOver) setIsWorkspaceDragOver(true)
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setIsWorkspaceDragOver(false)
                }
              }}
              onDrop={(event) => void handleWorkspaceDrop(event)}
            >
              <input
                id="uf-create-folder"
                type="text"
                className="uf-input is-mono"
                placeholder={
                  isWorkspaceDragOver && canEditFolderPath
                    ? t('createProject.dropWorkspaceActive')
                    : t('createProject.folderPlaceholder')
                }
                value={folderPath}
                readOnly={!canEditFolderPath}
                onChange={(e) => setFolderPath(e.target.value)}
              />
              {canEditFolderPath && (
                <button
                  type="button"
                  className="uf-btn-secondary"
                  disabled={isSubmitting}
                  onClick={() => void handlePickWorkspaceFolder()}
                >
                  <FolderOpenIcon size={15} />
                  <span>{t('createProject.browse')}</span>
                </button>
              )}
            </div>
          </div>

          <div className="uf-field">
            <span className="uf-label">{t('createProject.modeLabel')}</span>
            <div className="uf-mode-grid">
              <button
                type="button"
                className={`uf-choice-card ${designSourceMode === 'scratch' ? 'is-selected' : ''}`}
                onClick={() => setDesignSourceMode('scratch')}
              >
                <div className="uf-choice-top">
                  <span className="uf-choice-title">{t('createProject.modeScratchTitle')}</span>
                </div>
                <span className="uf-choice-desc">{t('createProject.modeScratchDesc')}</span>
              </button>

              <button
                type="button"
                className={`uf-choice-card ${designSourceMode === 'existing' ? 'is-selected' : ''}`}
                onClick={() => setDesignSourceMode('existing')}
              >
                <div className="uf-choice-top">
                  <span className="uf-choice-title">{t('createProject.modeExistingTitle')}</span>
                </div>
                <span className="uf-choice-desc">{t('createProject.modeExistingDesc')}</span>
              </button>
            </div>
          </div>

          <div className="uf-field">
            <div className="uf-field-head">
              <span className="uf-label">
                {designSourceMode === 'scratch'
                  ? t('createProject.refsLabel')
                  : t('createProject.sourcesLabel')}
              </span>
              <span className="uf-field-hint">
                {designSourceMode === 'scratch'
                  ? t('createProject.refsHint')
                  : t('createProject.sourcesHint')}
              </span>
            </div>

            <div
              className={`uf-folder-list ${isExtraDragOver ? 'is-drag-over' : ''}`}
              onDragEnter={(event) => {
                if (isSubmitting) return
                event.preventDefault()
                event.stopPropagation()
                setIsExtraDragOver(true)
              }}
              onDragOver={(event) => {
                if (isSubmitting) return
                event.preventDefault()
                event.stopPropagation()
                event.dataTransfer.dropEffect = 'copy'
                if (!isExtraDragOver) setIsExtraDragOver(true)
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setIsExtraDragOver(false)
                }
              }}
              onDrop={(event) => void handleExtraDrop(event)}
            >
              {activeFolders.map((folder) => (
                <div key={folder} className="uf-folder-item">
                  <div className="uf-folder-item-left" title={folder}>
                    {designSourceMode === 'scratch' ? (
                      <ImageRefIcon size={14} />
                    ) : (
                      <FolderIcon size={14} />
                    )}
                    <span className="uf-folder-path">{folder}</span>
                  </div>
                  <button
                    type="button"
                    className="uf-icon-btn is-sm is-danger"
                    title={t('createProject.removeFolder')}
                    aria-label={t('createProject.removeFolder')}
                    onClick={() => handleRemoveFolder(folder)}
                  >
                    <CloseIcon size={12} strokeWidth={1.7} />
                  </button>
                </div>
              ))}

              <button
                type="button"
                className={`uf-add-folder-btn ${isExtraDragOver ? 'is-drag-over' : ''}`}
                disabled={isSubmitting}
                onClick={() => void handleAddFolder()}
              >
                <PlusIcon size={13} />
                <span>
                  {isExtraDragOver
                    ? t('createProject.dropExtraActive')
                    : designSourceMode === 'scratch'
                      ? t('createProject.addRefFolder')
                      : t('createProject.addSourceFolder')}
                </span>
              </button>
            </div>
          </div>
        </div>

        <footer className="uf-modal-footer">
          <span className="uf-field-hint">{t('createProject.footerHint')}</span>
          <div className="uf-modal-footer-actions">
            <button
              type="button"
              className="uf-btn-secondary"
              disabled={isSubmitting}
              onClick={onClose}
            >
              {t('common.cancel')}
            </button>
            <button type="submit" className="uf-btn-primary" disabled={!canSubmit}>
              <span>{submitLabel}</span>
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}
