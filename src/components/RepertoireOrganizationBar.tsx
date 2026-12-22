import React, { useState } from 'react';
import { FolderPlus, Star, Trash2 } from 'lucide-react';
import type { LibraryCollection } from '../storage/libraryMetadataStore';
import type { LibrarySortMode } from '../utils/repertoireLibraryHelpers';

interface RepertoireOrganizationBarProps {
  favoritesCount: number;
  onlyFavorites: boolean;
  onToggleOnlyFavorites: () => void;
  collections: readonly LibraryCollection[];
  activeCollectionId: string | null;
  onSelectCollection: (collectionId: string | null) => void;
  onCreateCollection: (name: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  allTags: readonly string[];
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
  sortBy: LibrarySortMode;
  onChangeSort: (sort: LibrarySortMode) => void;
}

export const RepertoireOrganizationBar: React.FC<RepertoireOrganizationBarProps> = ({
  favoritesCount,
  onlyFavorites,
  onToggleOnlyFavorites,
  collections,
  activeCollectionId,
  onSelectCollection,
  onCreateCollection,
  onDeleteCollection,
  allTags,
  activeTag,
  onSelectTag,
  sortBy,
  onChangeSort,
}) => {
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');

  const submitCollection = () => {
    const trimmed = newCollectionName.trim();
    if (!trimmed) return;
    onCreateCollection(trimmed);
    setNewCollectionName('');
    setCreatingCollection(false);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onToggleOnlyFavorites}
          aria-pressed={onlyFavorites}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition-colors min-h-[36px] ${
            onlyFavorites
              ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
              : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Star
            className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-amber-500 text-amber-500' : ''}`}
            aria-hidden="true"
          />
          Favorites{favoritesCount > 0 ? ` (${favoritesCount})` : ''}
        </button>

        {collections.length > 0 && (
          <div className="inline-flex items-center gap-1">
            <select
              aria-label="Filter by collection"
              value={activeCollectionId ?? ''}
              onChange={(e) => onSelectCollection(e.target.value || null)}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 min-h-[36px]"
            >
              <option value="">All collections</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.pieceIds.length})
                </option>
              ))}
            </select>
            {activeCollectionId && (
              <button
                type="button"
                onClick={() => onDeleteCollection(activeCollectionId)}
                title="Delete selected collection"
                aria-label="Delete selected collection"
                className="inline-flex items-center justify-center rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 min-h-[36px] min-w-[36px]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {creatingCollection ? (
          <div className="inline-flex items-center gap-1.5">
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submitCollection();
                } else if (e.key === 'Escape') {
                  setCreatingCollection(false);
                }
              }}
              placeholder="Collection name"
              aria-label="New collection name"
              maxLength={48}
              autoFocus
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 w-36 min-h-[36px]"
            />
            <button
              type="button"
              onClick={submitCollection}
              className="rounded-lg bg-blue-600 text-white px-2.5 py-1.5 font-medium hover:bg-blue-700 min-h-[36px]"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setCreatingCollection(false)}
              className="rounded-lg px-2 py-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 min-h-[36px]"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCreatingCollection(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#D0D5DD] dark:border-[#343E52] px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 min-h-[36px]"
          >
            <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
            New collection
          </button>
        )}

        {allTags.length > 0 && (
          <select
            aria-label="Filter by tag"
            value={activeTag ?? ''}
            onChange={(e) => onSelectTag(e.target.value || null)}
            className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 min-h-[36px]"
          >
            <option value="">All tags</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </select>
        )}
      </div>

      <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
        <span>Sort</span>
        <select
          aria-label="Sort repertoire pieces"
          value={sortBy}
          onChange={(e) => onChangeSort(e.target.value as LibrarySortMode)}
          className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 min-h-[36px]"
        >
          <option value="default">Default</option>
          <option value="recent">Recently played</option>
          <option value="title">Title (A–Z)</option>
          <option value="difficulty">Difficulty</option>
        </select>
      </label>
    </div>
  );
};
