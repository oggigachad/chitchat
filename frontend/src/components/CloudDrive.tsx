import { mutate } from '../lib/mutate';
import { showToast } from '../lib/toast';
import React, { useState, useRef } from 'react';
import {
  HardDrive,
  UploadCloud,
  FolderPlus,
  Image as ImageIcon,
  Film,
  Music,
  FileText,
  Archive,
  Search,
  Download,
  Trash2,
  CopyCheck,
  Clock,
  Folder,
  Eye,
} from 'lucide-react';
import { safeHref } from '../lib/url';

interface CloudDriveProps {
  token: string;
  filesData: {
    files: any[];
    folders: any[];
    storageUsedBytes: number;
    storageQuotaBytes: number;
  };
  onRefresh: () => void;
}

type UploadState =
  | { status: 'idle' }
  | { status: 'uploading'; progress: number };

export const CloudDrive: React.FC<CloudDriveProps> = ({
  token,
  filesData,
  onRefresh,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedFolder, setSelectedFolder] = useState<string>('root');
  const [searchQuery, setSearchQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [uploadState, setUploadState] = useState<UploadState>({ status: 'idle' });
  const [previewFile, setPreviewFile] = useState<any | null>(null);

  const [compression, setCompression] = useState('none');
  const [sharing, setSharing] = useState<any>(null);
  const [minutes, setMinutes] = useState(60);
  const [link, setLink] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function changeLink(method: 'POST' | 'DELETE') {
    setBusy(true);
    try {
      const response = await fetch('/api/files/' + sharing.id + '/share', {
        method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({minutes}) : undefined,
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      setLink(result.url ? new URL(result.url, location.origin).href : '');
      setSharing({...sharing, shareExpires: result.expires});
      setNotice(result.url ? '' : 'Link revoked');
      onRefresh();
    } catch {
      setNotice('Could not update the link. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length || uploadState.status === 'uploading') return;
    const files = Array.from(fileList);
    setUploadState({ status: 'uploading', progress: 15 });

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const formData = new FormData();
        formData.append('drive', '1');
        formData.append('compression', compression);
        formData.append('file', file);
        formData.append('folderId', selectedFolder);
        setUploadState({
          status: 'uploading',
          progress: Math.round(((i + 0.5) / files.length) * 100),
        });

        if (!await mutate('/api/files/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        })) return;
      }
      setUploadState({ status: 'uploading', progress: 100 });
    } finally {
      onRefresh();
      if (fileInputRef.current) fileInputRef.current.value = '';
      setTimeout(() => {
        setUploadState({ status: 'idle' });
      }, 500);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    if (!await mutate('/api/files/folders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: newFolderName.trim(), isShared: true }),
    })) return;
    setNewFolderName('');
    onRefresh();
  };

  const handleDeleteFile = async (id: string) => {
    if (!await mutate(`/api/files/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })) return;
    if (previewFile?.id === id) setPreviewFile(null);
    onRefresh();
  };

  const usedMB = ((filesData.storageUsedBytes || 0) / (1024 * 1024)).toFixed(2);
  const filteredFiles = (filesData.files || []).filter((f) => {
    if (selectedFolder !== 'root' && f.folderId !== selectedFolder) return false;
    if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
    if (
      searchQuery.trim() &&
      !f.originalName.toLowerCase().includes(searchQuery.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6 text-white">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-brand-blue" />
            Shared Media &amp; Cloud Files
          </h2>
          <p className="text-xs text-[#B6B8C3]">
            Upload and organize photos, videos, audio and documents.
          </p>
        </div>

        <div className="bg-[#151136]/85 border border-white/10 rounded-2xl p-3.5 min-w-[260px] shadow-xl">
          <div className="flex items-center justify-between text-xs font-semibold text-white mb-1.5">
            <span>Storage Used</span>
            <span className="text-brand-blue">
              {usedMB} MB
            </span>
          </div>
        </div>
      </div>

      <label className="flex items-center gap-3 text-sm">Upload compression
        <select className="rounded-lg bg-slate-800 p-2" value={compression} disabled={uploadState.status === 'uploading'}
          onChange={e => setCompression(e.target.value)}>
          <option value="none">Original file</option>
          <option value="image">Optimize still images as WebP when smaller</option>
          <option value="zip">Lossless ZIP per file</option>
        </select>
      </label>
      {sharing && <div className="fixed inset-0 z-[120] bg-black/70 grid place-items-center p-4">
        <div role="dialog" aria-label="Expiring link" className="space-y-4 bg-slate-900 rounded-2xl p-6 w-full max-w-md">
          <h3 className="font-semibold truncate">Share {sharing.originalName}</h3>
          <p className="text-sm">Anyone with the link can download until it expires. Creating a new link replaces the previous one.</p>
          {!sharing.filename.startsWith('drive-') && <p className="text-xs">Other copies and original media URLs remain available.</p>}
          <label>Expires in <select className="rounded-lg bg-slate-800 p-2" value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
            <option value={15}>15 minutes</option><option value={60}>1 hour</option>
            <option value={1440}>1 day</option><option value={10080}>7 days</option>
          </select></label>
          {sharing.shareExpires && <p className="text-sm">Link expiration {new Date(sharing.shareExpires).toLocaleString()}</p>}
          {link && <div className="flex gap-2">
            <input aria-label="Download link" className="bg-slate-800 p-2 rounded min-w-0 flex-1" readOnly value={link} onFocus={e => e.target.select()}/>
            <button onClick={async () => {
              try { await navigator.clipboard.writeText(link); setNotice('Copied'); }
              catch { setNotice('Select the link and copy it manually.'); }
            }}>Copy</button>
          </div>}
          <p role="status">{notice}</p>
          <div className="flex gap-4 justify-end">
            <button disabled={busy} onClick={() => setSharing(null)}>Close</button>
            {sharing.shareExpires && <button disabled={busy} className="text-red-300" onClick={() => changeLink('DELETE')}>Revoke link</button>}
            <button disabled={busy} className="text-sky-300" onClick={() => changeLink('POST')}>Create link</button>
          </div>
        </div>
      </div>}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFileUpload(e.dataTransfer.files);
          }}
          className="lg:col-span-7 bg-[#151136]/80 border-2 border-dashed border-brand-blue/30 hover:border-brand-blue rounded-3xl p-7 flex flex-col items-center justify-center text-center transition-all shadow-2xl"
        >
          <UploadCloud className="w-10 h-10 text-brand-blue mb-2" />
          <div className="text-sm font-bold text-white">
            Drag &amp; Drop Images, Videos, Audio or Documents
          </div>
          <p className="text-xs text-[#B6B8C3] mt-1 mb-4">
            Files up to 50 MB are scanned before storage.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadState.status === 'uploading'}
            className="px-6 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90"
          >
            {uploadState.status === 'uploading'
              ? `Uploading (${uploadState.progress}%)...`
              : 'Select Files to Upload'}
          </button>
        </div>

        <div className="lg:col-span-5 bg-[#151136]/85 border border-white/10 rounded-3xl p-5 space-y-4 shadow-2xl">
          <form onSubmit={handleCreateFolder} className="flex gap-2">
            <input
              type="text"
              placeholder="New Shared Folder Name..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              className="flex-1 bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5" /> Create
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setSelectedFolder('root')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 ${
                selectedFolder === 'root'
                  ? 'bg-brand-blue text-brand-dark font-semibold'
                  : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10'
              }`}
            >
              <Folder className="w-3.5 h-3.5" /> All Files
            </button>
            {(filesData.folders || []).map((fld) => (
              <button
                key={fld.id}
                onClick={() => setSelectedFolder(fld.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 ${
                  selectedFolder === fld.id
                    ? 'bg-brand-blue text-brand-dark font-semibold'
                    : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10'
                }`}
              >
                <Folder className="w-3.5 h-3.5" /> {fld.name}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#B6B8C3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search uploaded files..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'All Types' },
              { id: 'image', label: 'Images', icon: ImageIcon },
              { id: 'video', label: 'Videos', icon: Film },
              { id: 'audio', label: 'Audio', icon: Music },
              { id: 'pdf', label: 'PDFs', icon: FileText },
              { id: 'archive', label: 'Archives', icon: Archive },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                  categoryFilter === cat.id
                    ? 'bg-brand-blue text-brand-dark'
                    : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {previewFile && (
        <div className="bg-[#161238] border border-white/15 text-white rounded-3xl p-5 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold">{previewFile.originalName}</h4>
              <p className="text-xs text-[#B6B8C3]">
                {formatBytes(previewFile.size)}
              </p>
            </div>
            <button
              onClick={() => setPreviewFile(null)}
              className="px-3.5 py-1.5 rounded-full bg-white/10 text-xs hover:bg-white/15"
            >
              Close Preview
            </button>
          </div>

          <div className="bg-black/80 rounded-2xl p-4 flex items-center justify-center max-h-[420px] overflow-hidden">
            {previewFile.category === 'image' && (
              <img
                src={previewFile.url}
                alt={previewFile.originalName}
                className="max-h-[380px] object-contain rounded"
              />
            )}
            {previewFile.category === 'video' && (
              <video src={previewFile.url} controls className="max-h-[380px] w-full" />
            )}
            {previewFile.category === 'audio' && (
              <audio src={previewFile.url} controls className="w-full max-w-md" />
            )}
            {previewFile.category === 'archive' && (
              <a href={safeHref(previewFile.url)} download={previewFile.originalName} className="text-sky-300">Download archive</a>
            )}
            {(previewFile.category === 'pdf' || previewFile.category === 'document') && (
              <iframe
                src={previewFile.url}
                title={previewFile.originalName}
                className="w-full h-[360px] bg-white rounded"
              />
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filteredFiles.map((file) => (
          <div
            key={file.id}
            className="bg-[#151136]/85 border border-white/10 rounded-3xl overflow-hidden shadow-xl flex flex-col justify-between"
          >
            <div>
              <div className="h-36 bg-[#0B0820] flex items-center justify-center relative overflow-hidden">
                {file.category === 'image' ? (
                  <img
                    src={file.url}
                    alt={file.originalName}
                    className="w-full h-full object-cover"
                  />
                ) : file.category === 'video' ? (
                  <Film className="w-10 h-10 text-brand-blue" />
                ) : file.category === 'audio' ? (
                  <Music className="w-10 h-10 text-emerald-400" />
                ) : file.category === 'archive' ? (
                  <Archive className="w-10 h-10 text-amber-400" />
                ) : (
                  <FileText className="w-10 h-10 text-[#B6B8C3]" />
                )}

              </div>

              <div className="p-3.5">
                <div className="text-xs font-bold text-white truncate" title={file.originalName}>
                  {file.originalName}
                </div>
                <div className="text-[11px] text-[#B6B8C3] mt-0.5">
                  {formatBytes(file.size)}
                </div>
                {file.expiresAt && (
                  <div className="text-[10px] text-amber-300 flex items-center gap-1 mt-1">
                    <Clock className="w-3 h-3" /> Expires{' '}
                    {new Date(file.expiresAt).toLocaleDateString()}
                  </div>
                )}
              </div>
            </div>

            <div className="px-3.5 py-2.5 bg-white/5 border-t border-white/10 flex items-center justify-between">
              <button
                onClick={() => setPreviewFile(file)}
                className="text-xs font-semibold text-brand-blue hover:underline flex items-center gap-1"
              >
                <Eye className="w-3.5 h-3.5" /> Preview
              </button>
              <div className="flex items-center gap-2">
                <button aria-label={'Share ' + file.originalName} className="text-sky-300 text-xs" onClick={() => {
                  setSharing(file); setLink(''); setNotice('');
                }}>Share</button>
                <a
                  href={safeHref(file.url)}
                  download={file.originalName}
                  className="text-[#B6B8C3] hover:text-white"
                  title="Download"
                  aria-label={`Download ${file.originalName}`}
                >
                  <Download className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => handleDeleteFile(file.id)}
                  className="text-[#B6B8C3] hover:text-red-400"
                  title="Delete"
                  aria-label={`Delete ${file.originalName}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
