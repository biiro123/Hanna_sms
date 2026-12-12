import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  FolderOpen,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { WebsiteMediaItem } from '../shared/types.ts';
import { Modal } from './Modal.tsx';

type FolderFilter = 'all' | 'root' | 'staff' | 'students';
type MediaCategory = WebsiteMediaItem['category'];

const CATEGORY_OPTIONS: MediaCategory[] = ['Campus', 'Pupils', 'Classrooms', 'Sports & Masjid'];

const formatCategoryLabel = (cat: MediaCategory): string => (cat === 'Campus' ? 'School' : cat);

const FOLDER_LABELS: Record<WebsiteMediaItem['folder'], string> = {
  root: 'assets/images/',
  staff: 'assets/images/staff/',
  students: 'assets/images/students/',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function isContainAsset(item: WebsiteMediaItem): boolean {
  const name = item.filename.toLowerCase();
  return (
    name.endsWith('.svg') ||
    item.slot_key === 'logo' ||
    item.slot_key === 'fees2027' ||
    name.includes('logo')
  );
}

export const WebsiteMediaView: React.FC = () => {
  const [items, setItems] = useState<WebsiteMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [folderFilter, setFolderFilter] = useState<FolderFilter>('all');
  const [search, setSearch] = useState('');
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Add new photo form state
  const [addOpen, setAddOpen] = useState(false);
  const [newFolder, setNewFolder] = useState<WebsiteMediaItem['folder']>('root');
  const [newCategory, setNewCategory] = useState<MediaCategory>('Campus');
  const [newTitle, setNewTitle] = useState('');
  const [newCaption, setNewCaption] = useState('');
  const [newFilename, setNewFilename] = useState('');
  const [newDataUrl, setNewDataUrl] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const addFileInputRef = useRef<HTMLInputElement | null>(null);

  // Edit details modal
  const [editTarget, setEditTarget] = useState<WebsiteMediaItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [editCategory, setEditCategory] = useState<MediaCategory>('Campus');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WebsiteMediaItem | null>(null);

  // Hidden per-card replace file inputs
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  const loadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ media: WebsiteMediaItem[] }>('/api/website-media');
      setItems(res.media);
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to load website images.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  const handleReplaceFile = async (item: WebsiteMediaItem, file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setBusySlot(item.slot_key);
    try {
      const dataBase64 = await readFileAsDataUrl(file);
      const res = await apiFetch<{ item: WebsiteMediaItem; message: string }>('/api/website-media/replace', {
        method: 'POST',
        body: JSON.stringify({
          slot_key: item.slot_key,
          dataBase64,
        }),
      });
      setItems((prev) => prev.map((entry) => (entry.id === res.item.id ? res.item : entry)));
      setFeedback({ ok: true, text: res.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not replace the selected image.',
      });
    } finally {
      setBusySlot(null);
      const input = fileInputsRef.current[item.slot_key];
      if (input) input.value = '';
    }
  };

  const handleReset = async (item: WebsiteMediaItem) => {
    setFeedback(null);
    setBusySlot(item.slot_key);
    try {
      const res = await apiFetch<{ item: WebsiteMediaItem; message: string }>(
        `/api/website-media/${item.id}/reset`,
        { method: 'POST' }
      );
      setItems((prev) => prev.map((entry) => (entry.id === res.item.id ? res.item : entry)));
      setFeedback({ ok: true, text: res.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reset image.',
      });
    } finally {
      setBusySlot(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const item = deleteTarget;
    setFeedback(null);
    setBusySlot(item.slot_key);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(`/api/website-media/${item.id}`, {
        method: 'DELETE',
      });
      setItems((prev) => prev.filter((entry) => entry.id !== item.id));
      setDeleteTarget(null);
      setFeedback({ ok: true, text: res.message || `Moved "${item.filename}" to Recycle Bin.` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to delete photo.',
      });
      setDeleteTarget(null);
    } finally {
      setBusySlot(null);
    }
  };

  const handlePickNewFile = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setNewDataUrl(dataUrl);
      if (!newFilename.trim()) {
        const cleanBase = file.name.replace(/\.[^.]+$/, '');
        setNewFilename(cleanBase);
      }
      if (!newTitle.trim()) {
        const readable = file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        setNewTitle(readable);
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to load chosen file.',
      });
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDataUrl) {
      setFeedback({ ok: false, text: 'Choose an image file from your computer or phone first.' });
      return;
    }
    setAdding(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ item: WebsiteMediaItem; message: string }>('/api/website-media/add', {
        method: 'POST',
        body: JSON.stringify({
          folder: newFolder,
          category: newCategory,
          title: newTitle,
          caption: newCaption,
          filename: newFilename,
          dataBase64: newDataUrl,
        }),
      });
      setItems((prev) => [...prev, res.item]);
      setFeedback({ ok: true, text: res.message });
      setNewTitle('');
      setNewCaption('');
      setNewFilename('');
      setNewDataUrl(null);
      setAddOpen(false);
      if (addFileInputRef.current) addFileInputRef.current.value = '';
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to upload new website image.',
      });
    } finally {
      setAdding(false);
    }
  };

  const openEditModal = (item: WebsiteMediaItem) => {
    setEditTarget(item);
    setEditTitle(item.title);
    setEditCaption(item.caption);
    setEditCategory(item.category);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ item: WebsiteMediaItem; message: string }>('/api/website-media/replace', {
        method: 'POST',
        body: JSON.stringify({
          slot_key: editTarget.slot_key,
          title: editTitle,
          caption: editCaption,
          category: editCategory,
        }),
      });
      setItems((prev) => prev.map((entry) => (entry.id === res.item.id ? res.item : entry)));
      setFeedback({ ok: true, text: res.message });
      setEditTarget(null);
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to update image details.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const query = search.trim().toLowerCase();
  const filteredItems = items.filter((item) => {
    if (folderFilter !== 'all' && item.folder !== folderFilter) return false;
    if (!query) return true;
    return (
      item.filename.toLowerCase().includes(query) ||
      item.slot_key.toLowerCase().includes(query) ||
      item.title.toLowerCase().includes(query) ||
      item.caption.toLowerCase().includes(query) ||
      item.category.toLowerCase().includes(query)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-slate-950">
            Live Website &amp; Gallery Images Manager
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            Replace any existing school image (such as <code className="font-mono text-xs text-slate-800">bg1.jpg</code>,{' '}
            <code className="font-mono text-xs text-slate-800">pupils.jpg</code>,{' '}
            <code className="font-mono text-xs text-slate-800">play.jpg</code>, or{' '}
            <code className="font-mono text-xs text-slate-800">logo_3decd228.jpg</code>) or add new photos directly from your computer or phone. Changes publish immediately to the public website.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadMedia()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setAddOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16803C] hover:bg-[#135332] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4" />
            <span>{addOpen ? 'Close Upload Form' : 'Add New Photo'}</span>
          </button>
        </div>
      </div>

      {/* Status Alert */}
      {feedback && (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2.5 ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.ok && <CheckCircle2 className="w-4 h-4 text-[#16803C] shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Collapsible Add New Photo Form */}
      {addOpen && (
        <form
          onSubmit={handleAddSubmit}
          className="rounded-xl border border-emerald-200 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-950">
                Upload New Image to Website / Subfolder
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Supports JPG, PNG, WebP, or SVG under 5 MB.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="new-media-folder" className="block text-xs font-semibold text-slate-700 mb-1">
                Destination Folder
              </label>
              <select
                id="new-media-folder"
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value as WebsiteMediaItem['folder'])}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B63CE] focus:outline-none"
              >
                <option value="root">assets/images/ (Main Website &amp; Gallery)</option>
                <option value="staff">assets/images/staff/ (Staff Folder)</option>
                <option value="students">assets/images/students/ (Students Folder)</option>
              </select>
            </div>

            <div>
              <label htmlFor="new-media-category" className="block text-xs font-semibold text-slate-700 mb-1">
                Gallery Category
              </label>
              <select
                id="new-media-category"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as MediaCategory)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B63CE] focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((cat) => (
                  <option key={cat} value={cat}>
                    {formatCategoryLabel(cat)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="new-media-filename" className="block text-xs font-semibold text-slate-700 mb-1">
                File Name Label (Optional)
              </label>
              <input
                id="new-media-filename"
                type="text"
                value={newFilename}
                onChange={(e) => setNewFilename(e.target.value)}
                placeholder="e.g. assembly_2027"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0B63CE] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-media-title" className="block text-xs font-semibold text-slate-700 mb-1">
                Photo Title *
              </label>
              <input
                id="new-media-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Science Class Practicals 2027"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0B63CE] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="new-media-caption" className="block text-xs font-semibold text-slate-700 mb-1">
                Caption / Description
              </label>
              <input
                id="new-media-caption"
                type="text"
                value={newCaption}
                onChange={(e) => setNewCaption(e.target.value)}
                placeholder="Brief caption shown below the photo in Gallery"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0B63CE] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-4">
              <input
                ref={addFileInputRef}
                id="new-media-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/svg+xml"
                onChange={(e) => void handlePickNewFile(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => addFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#0B63CE]" />
                <span>{newDataUrl ? 'Change Selected Image' : 'Choose Image File'}</span>
              </button>
              {newDataUrl && (
                <div className="flex items-center gap-2.5">
                  <img
                    src={newDataUrl}
                    alt="Selected preview"
                    className="w-12 h-9 rounded border border-slate-200 object-cover bg-slate-50"
                  />
                  <span className="text-xs font-medium text-emerald-700">Ready to publish live</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adding || !newDataUrl}
                className="rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] disabled:opacity-50 px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {adding ? 'Uploading...' : 'Upload & Publish Live'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white border border-slate-200 self-start">
          {(
            [
              { key: 'all', label: `All (${items.length})` },
              { key: 'root', label: 'assets/images' },
              { key: 'staff', label: 'staff/' },
              { key: 'students', label: 'students/' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFolderFilter(tab.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                folderFilter === tab.key
                  ? 'bg-[#0B63CE] text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by filename, slot, or title..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs focus:border-[#0B63CE] focus:outline-none"
          />
        </div>
      </div>

      {/* Media Grid */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 animate-pulse">
              <div className="aspect-16/10 rounded-lg bg-slate-100" />
              <div className="h-3 w-1/2 bg-slate-100 rounded" />
              <div className="h-4 w-3/4 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">No images match your current filter.</p>
          <button
            type="button"
            onClick={() => {
              setFolderFilter('all');
              setSearch('');
            }}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item) => {
            const isBusy = busySlot === item.slot_key;
            const canReset = item.is_custom === 0 && item.file_url !== item.default_url;
            const canDelete = item.is_custom === 1;

            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-16/10 bg-slate-100 border-b border-slate-100 overflow-hidden">
                    <img
                      src={item.file_url}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full ${
                        isContainAsset(item) ? 'object-contain bg-white p-3' : 'object-cover'
                      }`}
                    />
                  </div>

                  <div className="p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500 truncate">
                      <span>{FOLDER_LABELS[item.folder] + item.filename}</span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{formatCategoryLabel(item.category)}</span>
                    </div>
                    <h3 className="font-display font-bold text-sm text-slate-950 leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-2">{item.caption}</p>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <input
                    ref={(el) => {
                      fileInputsRef.current[item.slot_key] = el;
                    }}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/svg+xml"
                    onChange={(e) => void handleReplaceFile(item, e.target.files?.[0])}
                    className="hidden"
                  />

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => fileInputsRef.current[item.slot_key]?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] disabled:opacity-60 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Saving...' : 'Replace Image'}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Text</span>
                    </button>

                    {canReset && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReset(item)}
                        title="Restore original bundled image"
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 text-xs font-medium text-amber-900 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(item)}
                        title="Move custom photo to Recycle Bin"
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 py-1.5 text-xs font-medium text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Title / Caption / Category Modal */}
      <Modal
        open={editTarget !== null}
        title={editTarget ? `Edit Photo Details · ${editTarget.filename}` : 'Edit Photo Details'}
        subtitle={editTarget ? `Slot: ${editTarget.slot_key} · ${FOLDER_LABELS[editTarget.folder]}` : undefined}
        onClose={() => setEditTarget(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-media-meta-form"
              disabled={savingEdit}
              className="rounded-lg bg-[#16803C] hover:bg-[#135332] disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        <form id="edit-media-meta-form" onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label htmlFor="edit-media-title" className="block text-xs font-semibold text-slate-700 mb-1">
              Display Title *
            </label>
            <input
              id="edit-media-title"
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0B63CE] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-media-category" className="block text-xs font-semibold text-slate-700 mb-1">
              Gallery Category
            </label>
            <select
              id="edit-media-category"
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as MediaCategory)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0B63CE] focus:outline-none"
            >
              {CATEGORY_OPTIONS.map((cat) => (
                <option key={cat} value={cat}>
                  {formatCategoryLabel(cat)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="edit-media-caption" className="block text-xs font-semibold text-slate-700 mb-1">
              Caption
            </label>
            <textarea
              id="edit-media-caption"
              rows={3}
              value={editCaption}
              onChange={(e) => setEditCaption(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0B63CE] focus:outline-none"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Photo Confirmation Modal */}
      <Modal
        open={deleteTarget !== null}
        title="Move Gallery Photo to Recycle Bin?"
        subtitle={deleteTarget ? `${deleteTarget.title} (${deleteTarget.filename})` : undefined}
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={Boolean(deleteTarget && busySlot === deleteTarget.slot_key)}
              onClick={() => void handleConfirmDelete()}
              className="rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {deleteTarget && busySlot === deleteTarget.slot_key ? 'Archiving...' : 'Move to Recycle Bin'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700 leading-relaxed">
          This uploaded photo will be removed from the live website and archived in the <strong>Recycle Bin</strong>{' '}
          where only the Admin or Director can restore or permanently delete it.
        </p>
      </Modal>
    </div>
  );
};
